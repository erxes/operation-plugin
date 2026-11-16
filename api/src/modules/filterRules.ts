import { ConditionGroup, type ConditionRule, RelativeAmount } from '@erxes/core-contract';
import { ORPCError } from '@orpc/server';
import {
  and,
  arrayOverlaps,
  type Column,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  not,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { z } from 'zod';
import { contains } from '#/modules/shared.ts';

/**
 * A list's filter bar (erxes-ui's `ListFilter`) sends core's condition group as JSON, its rules
 * on the fields the UI gives it.
 */
export const FilterRules = z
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

/** A rule on a field the list hasn't, or with an operator the field can't apply. */
export const refuse = (rule: ConditionRule): never => {
  throw new ORPCError('BAD_REQUEST', {
    message: `The list can't be filtered by ${rule.path} ${rule.op}`,
  });
};

const Texts = z
  .array(z.union([z.string(), z.number()]).transform(String))
  .min(1)
  .max(500);

const Whole = z.coerce.number().int();

/** The values a rule picks: the list of "is any of", or the one of "is". */
export const textsOf = (rule: ConditionRule) =>
  Texts.safeParse(rule.op === 'in' || rule.op === 'not_in' ? rule.value : [rule.value]).data ??
  refuse(rule);

export const wholesOf = (rule: ConditionRule) =>
  textsOf(rule).map((value) => Whole.safeParse(value).data ?? refuse(rule));

/** A member rule's ids, `me` being who asks. */
export const membersOf = (userId: string) => (rule: ConditionRule) => () =>
  textsOf(rule).map((id) => (id === 'me' ? userId : id));

const nullable = (column: Column | SQL, rule: ConditionRule) =>
  rule.op === 'exists' ? isNotNull(column) : rule.op === 'not_exists' ? isNull(column) : null;

/** A choice or member: is (any of), is not (any of), set, empty. */
export const pick = (column: Column, rule: ConditionRule, values: () => unknown[]) => {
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

export const number = (column: Column, rule: ConditionRule) => {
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
export const date = (column: Column, rule: ConditionRule, day: boolean) => {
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

export const text = (column: Column, rule: ConditionRule) => {
  const value = z.string().max(200).safeParse(rule.value).data ?? refuse(rule);

  if (rule.op === 'contains') return ilike(column, contains(value));

  if (rule.op === 'not_contains') return not(ilike(column, contains(value)));

  return refuse(rule);
};

/**
 * An array of ids (tags, teams, members): has any of, has none of, has some, has none.
 * `values` are the rule's ids, or a member rule's (`membersOf`).
 */
export const tagged = (column: Column, rule: ConditionRule, values = () => textsOf(rule)) => {
  if (rule.op === 'exists') return sql`cardinality(${column}) > 0`;

  if (rule.op === 'not_exists') return sql`cardinality(${column}) = 0`;

  if (rule.op === 'in' || rule.op === 'eq') return arrayOverlaps(column, values());

  if (rule.op === 'not_in' || rule.op === 'neq') return not(arrayOverlaps(column, values()));

  return refuse(rule);
};

/** A group's rules as SQL: all of them, or any (a group from the advanced filter). */
export const groupSql = (
  group: ConditionGroup,
  ruleSql: (rule: ConditionRule) => SQL | undefined,
): SQL | undefined => {
  const parts = group.rules.map((part) =>
    'rules' in part ? groupSql(part, ruleSql) : ruleSql(part),
  );

  return group.match === 'any' ? or(...parts) : and(...parts);
};
