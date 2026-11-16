import type { ConditionGroup, ConditionRule } from '@erxes/core-contract';
import { and, eq, gt, gte, isNull, lt, lte, not, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { cycles, milestones, projects, STATUS_TYPES, tasks } from '#/db/schema.ts';
import {
  date,
  groupSql,
  membersOf,
  number,
  pick,
  refuse,
  tagged,
  text,
  textsOf,
  wholesOf,
} from '#/modules/filterRules.ts';

/** Who is asking (`me` in a member rule) and the page's team (a cycle window is that team's). */
export type RuleContext = { userId: string; teamId: string | undefined };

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

/** One rule as SQL. A rule on a field the list hasn't, or an operator it can't apply, is refused. */
const ruleSql = (rule: ConditionRule, { userId, teamId }: RuleContext): SQL | undefined => {
  const member = membersOf(userId);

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
      return tagged(tasks.tagIds, rule);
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
export const filterSql = (group: ConditionGroup, context: RuleContext): SQL | undefined =>
  groupSql(group, (rule) => ruleSql(rule, context));
