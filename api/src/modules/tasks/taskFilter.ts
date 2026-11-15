import { ConditionGroup, type ConditionRule, RelativeAmount } from '@erxes/core-contract';
import { ORPCError } from '@orpc/server';
import {
  and,
  arrayOverlaps,
  type Column,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  not,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { z } from 'zod';
import { cycles, milestones, projects, STATUS_TYPES, tasks } from '#/db/schema.ts';
import { contains } from '#/modules/shared.ts';

/**
 * The list's filter bar (erxes-ui's `ListFilter`) sends core's condition group as JSON, its
 * rules on the fields the UI gives it (`ui/src/tasks/useTaskFields.tsx`).
 */
export const TaskRules = z
  .string()
  .max(20_000)
  .transform((text, context) => {
    try {
      const parsed: unknown = JSON.parse(text);

      return parsed;
    } catch {
      context.addIssue({ code: 'custom', message: 'filter is not JSON' });

      return z.NEVER;
    }
  })
  .pipe(ConditionGroup);

/** Who is asking (`me` in a member rule) and the page's team (a cycle window is that team's). */
export type RuleContext = { userId: string; teamId: string | undefined };

const refuse = (rule: ConditionRule): never => {
  throw new ORPCError('BAD_REQUEST', {
    message: `Tasks can't be filtered by ${rule.path} ${rule.op}`,
  });
};

const Texts = z
  .array(z.union([z.string(), z.number()]).transform(String))
  .min(1)
  .max(500);

const Whole = z.coerce.number().int();

/** The values a rule picks: the list of "is any of", or the one of "is". */
const textsOf = (rule: ConditionRule) =>
  Texts.safeParse(rule.op === 'in' || rule.op === 'not_in' ? rule.value : [rule.value]).data ??
  refuse(rule);

const wholesOf = (rule: ConditionRule) =>
  textsOf(rule).map((value) => Whole.safeParse(value).data ?? refuse(rule));

const nullable = (column: Column | SQL, rule: ConditionRule) =>
  rule.op === 'exists' ? isNotNull(column) : rule.op === 'not_exists' ? isNull(column) : null;

/** A choice or member: is (any of), is not (any of), set, empty. */
const pick = (column: Column, rule: ConditionRule, values: () => unknown[]) => {
  if (rule.op === 'in' || rule.op === 'eq') return inArray(column, values());

  if (rule.op === 'not_in' || rule.op === 'neq') {
    return or(isNull(column), not(inArray(column, values())));
  }

  return nullable(column, rule) ?? refuse(rule);
};

const Compare = z.enum(['eq', 'gt', 'gte', 'lt', 'lte']);

const SYMBOLS = { eq: '=', gt: '>', gte: '>=', lt: '<', lte: '<=' } as const;

/** `=`, `>`, `≥`, `<`, `≤` against `value`, or refused. */
const compared = (column: Column | SQL, rule: ConditionRule, value: unknown) => {
  const op = Compare.safeParse(rule.op).data;

  return op ? sql`${column} ${sql.raw(SYMBOLS[op])} ${value}` : refuse(rule);
};

const number = (column: Column, rule: ConditionRule) => {
  const empty = nullable(column, rule);

  if (empty) return empty;

  const value = Whole.safeParse(rule.value).data ?? refuse(rule);

  return rule.op === 'neq'
    ? or(isNull(column), not(eq(column, value)))
    : compared(column, rule, value);
};

/**
 * A date: within the last or next span, longer ago, set or empty, or compared with a day.
 * Day columns move from today's date, timestamps from now.
 */
const date = (column: Column, rule: ConditionRule, day: boolean) => {
  const empty = nullable(column, rule);

  if (empty) return empty;

  const now = day ? sql`current_date` : sql`now()`;

  const moved = (sign: '+' | '-') => {
    const span = RelativeAmount.safeParse(rule.value).data ?? refuse(rule);
    const shifted = sql`${now} ${sql.raw(sign)} make_interval(${sql.raw(span.unit)} => ${span.amount}::int)`;

    return day ? sql`(${shifted})::date` : shifted;
  };

  if (rule.op === 'within_last') return sql`${column} between ${moved('-')} and ${now}`;

  if (rule.op === 'more_than_ago') return lt(column, moved('-'));

  if (rule.op === 'within_next') return sql`${column} between ${now} and ${moved('+')}`;

  return compared(
    sql`(${column})::date`,
    rule,
    z.iso.date().safeParse(rule.value).data ?? refuse(rule),
  );
};

const text = (column: Column, rule: ConditionRule) => {
  const value = z.string().max(200).safeParse(rule.value).data ?? refuse(rule);

  if (rule.op === 'contains') return ilike(column, contains(value));

  if (rule.op === 'not_contains') return not(ilike(column, contains(value)));

  return refuse(rule);
};

/** Tags: has any of, has none of, has some, has none. */
const tagged = (rule: ConditionRule) => {
  if (rule.op === 'exists') return sql`cardinality(${tasks.tagIds}) > 0`;

  if (rule.op === 'not_exists') return sql`cardinality(${tasks.tagIds}) = 0`;

  if (rule.op === 'in' || rule.op === 'eq') return arrayOverlaps(tasks.tagIds, textsOf(rule));

  if (rule.op === 'not_in' || rule.op === 'neq') {
    return not(arrayOverlaps(tasks.tagIds, textsOf(rule)));
  }

  return refuse(rule);
};

const CYCLE_WINDOWS = ['none', 'current', 'previous', 'upcoming', 'anyPast', 'anyFuture'] as const;

type CycleWindow = (typeof CYCLE_WINDOWS)[number];

const cycleWindow = (window: CycleWindow, teamId: string | undefined) => {
  if (window === 'none') return isNull(tasks.cycleId);

  const team = teamId ? eq(cycles.teamId, teamId) : undefined;
  const now = new Date();

  if (window === 'previous' || window === 'upcoming') {
    // Each team's latest ended, or next starting, cycle.
    const latest = sql`(select distinct on (${cycles.teamId}) ${cycles.id} from ${cycles}
      where ${and(team, window === 'previous' ? lt(cycles.endDate, now) : gt(cycles.startDate, now))}
      order by ${cycles.teamId}, ${window === 'previous' ? sql`${cycles.endDate} desc` : sql`${cycles.startDate} asc`})`;

    return sql`${tasks.cycleId} in ${latest}`;
  }

  const when = {
    current: and(lte(cycles.startDate, now), gte(cycles.endDate, now)),
    anyPast: lt(cycles.endDate, now),
    anyFuture: gt(cycles.startDate, now),
  }[window];

  return sql`${tasks.cycleId} in (select ${cycles.id} from ${cycles} where ${and(team, when)})`;
};

const Windows = z.array(z.enum(CYCLE_WINDOWS));

/** In any of the cycle windows (the current cycle, no cycle …), or in none of them. */
const inCycle = (rule: ConditionRule, teamId: string | undefined) => {
  const windows = Windows.safeParse(textsOf(rule)).data ?? refuse(rule);
  const any = or(...windows.map((window) => cycleWindow(window, teamId)));

  if (rule.op === 'in' || rule.op === 'eq') return any;

  return rule.op === 'not_in' || rule.op === 'neq' ? not(any ?? sql`false`) : refuse(rule);
};

/** Tasks whose project matches `where`. */
const ofProjects = (where: SQL | undefined) =>
  sql`${tasks.projectId} in (select ${projects.id} from ${projects} where ${where})`;

const me = (userId: string) => (rule: ConditionRule) => () =>
  textsOf(rule).map((id) => (id === 'me' ? userId : id));

/** One rule as SQL. A rule on a field the list hasn't, or an operator it can't apply, is refused. */
const ruleSql = (rule: ConditionRule, { userId, teamId }: RuleContext): SQL | undefined => {
  const member = me(userId);

  switch (rule.path) {
    case 'subject.name':
      return text(tasks.name, rule);
    case 'subject.statusType':
      return pick(tasks.statusType, rule, () => wholesOf(rule));
    case 'subject.statusId':
      return pick(tasks.statusId, rule, () => textsOf(rule));
    case 'subject.priority':
      return pick(tasks.priority, rule, () => wholesOf(rule));
    case 'subject.assigneeId':
      return pick(tasks.assigneeId, rule, member(rule));
    case 'subject.createdBy':
      return pick(tasks.createdBy, rule, member(rule));
    case 'subject.projectId':
      return pick(tasks.projectId, rule, () => textsOf(rule));
    case 'subject.milestoneId':
      return pick(tasks.milestoneId, rule, () => textsOf(rule));
    case 'subject.cycle':
      return inCycle(rule, teamId);
    case 'subject.tagIds':
      return tagged(rule);
    case 'subject.estimatePoint':
      return number(tasks.estimatePoint, rule);
    case 'subject.startDate':
      return date(tasks.startDate, rule, true);
    case 'subject.targetDate':
      return date(tasks.targetDate, rule, true);
    case 'subject.createdAt':
      return date(tasks.createdAt, rule, false);
    case 'subject.updatedAt':
      return date(tasks.updatedAt, rule, false);
    case 'subject.completedAt':
      return and(
        eq(tasks.statusType, STATUS_TYPES.completed),
        date(tasks.statusChangedAt, rule, true),
      );
    case 'subject.projectStatus':
      return ofProjects(pick(projects.status, rule, () => wholesOf(rule)));
    case 'subject.projectPriority':
      return ofProjects(pick(projects.priority, rule, () => wholesOf(rule)));
    case 'subject.projectLeadId':
      return ofProjects(pick(projects.leadId, rule, member(rule)));
    case 'subject.projectMilestone':
      return sql`${tasks.projectId} in (select ${milestones.projectId} from ${milestones} where ${text(milestones.name, rule)})`;
    default:
      return refuse(rule);
  }
};

/** The filter's rules as SQL: all of them, or any (a group from the advanced filter). */
export const filterSql = (group: ConditionGroup, context: RuleContext): SQL | undefined => {
  const parts = group.rules.map((part) =>
    'rules' in part ? filterSql(part, context) : ruleSql(part, context),
  );

  return group.match === 'any' ? or(...parts) : and(...parts);
};
