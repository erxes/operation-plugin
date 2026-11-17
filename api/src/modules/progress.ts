import { and, eq, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import type { Progress, ProgressChart } from '#/db/columns.ts';
import { STATUS_TYPES, tasks } from '#/db/schema.ts';

// Scope is the sum of estimates, a task without one (or with 0) counting 1.
// Cancelled tasks are out of scope.

const scope = sql`coalesce(nullif(${tasks.estimatePoint}, 0), 1)`;

/** Scope sums over the selected tasks, for `select`. */
export const totals = {
  totalScope: sql<number>`coalesce(sum(${scope}) filter (where ${tasks.statusType} <> ${STATUS_TYPES.cancelled}), 0)::int`,
  totalStartedScope: sql<number>`coalesce(sum(${scope}) filter (where ${tasks.statusType} = ${STATUS_TYPES.started}), 0)::int`,
  totalCompletedScope: sql<number>`coalesce(sum(${scope}) filter (where ${tasks.statusType} = ${STATUS_TYPES.completed}), 0)::int`,
};

const inScope = sql`count(*) filter (where ${tasks.statusType} <> ${STATUS_TYPES.cancelled}) > 0`;

export const progressOf = async (tx: Tx, where: SQL | undefined): Promise<Progress> => {
  const [row] = await tx.select(totals).from(tasks).where(where);

  return row ?? { totalScope: 0, totalStartedScope: 0, totalCompletedScope: 0 };
};

/** Largest scope first; groups with only cancelled tasks are left out. */
export const progressByAssignee = (tx: Tx, where: SQL | undefined) =>
  tx
    .select({ assigneeId: tasks.assigneeId, ...totals })
    .from(tasks)
    .where(where)
    .groupBy(tasks.assigneeId)
    .having(inScope)
    .orderBy(sql`2 desc`);

export const progressByProject = (tx: Tx, where: SQL | undefined) =>
  tx
    .select({ projectId: tasks.projectId, ...totals })
    .from(tasks)
    .where(where)
    .groupBy(tasks.projectId)
    .having(inScope)
    .orderBy(sql`2 desc`);

export const progressByTeam = (tx: Tx, where: SQL | undefined) =>
  tx
    .select({ teamId: tasks.teamId, ...totals })
    .from(tasks)
    .where(where)
    .groupBy(tasks.teamId)
    .having(inScope)
    .orderBy(sql`2 desc`);

/** One assignee's tasks; `null` the unassigned ones; `undefined` everyone's. */
export const assignedTo = (assigneeId: string | null | undefined) =>
  assigneeId === undefined
    ? undefined
    : assigneeId === null
      ? isNull(tasks.assigneeId)
      : eq(tasks.assigneeId, assigneeId);

/** `YYYY-MM-DD` of `date` in `timeZone`. */
export const dayIn = (date: Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);

const addDays = (day: string, count: number) => {
  const date = new Date(`${day}T00:00:00Z`);

  date.setUTCDate(date.getUTCDate() + count);

  return date.toISOString().slice(0, 10);
};

/** Days from `first` to `last`, both included, at most a year. */
export const daysBetween = (first: string, last: string) => {
  const days: string[] = [];

  for (let day = first; day <= last && days.length < 366; day = addDays(day, 1)) days.push(day);

  return days;
};

/**
 * Started and completed scope, cumulative per day, by the day each task
 * reached its status. Days without changes carry the day before's totals.
 */
export const progressChart = async (
  tx: Tx,
  where: SQL | undefined,
  range: { from: Date; to: Date | null },
  timeZone: string,
): Promise<ProgressChart> => {
  const { totalScope } = await progressOf(tx, where);
  const day = sql<string>`to_char(${tasks.statusChangedAt} at time zone ${timeZone}, 'YYYY-MM-DD')`;

  const daily = await tx
    .select({
      day,
      started: sql<number>`coalesce(sum(${scope}) filter (where ${tasks.statusType} = ${STATUS_TYPES.started}), 0)::int`,
      completed: sql<number>`coalesce(sum(${scope}) filter (where ${tasks.statusType} = ${STATUS_TYPES.completed}), 0)::int`,
    })
    .from(tasks)
    .where(
      and(
        where,
        inArray(tasks.statusType, [STATUS_TYPES.started, STATUS_TYPES.completed]),
        isNotNull(tasks.statusChangedAt),
      ),
    )
    .groupBy(sql`1`)
    .orderBy(sql`1`);

  const first = dayIn(range.from, timeZone);
  const lastData = daily.at(-1)?.day;
  // Without an end, the chart shows at least a week.
  const candidates = [range.to ? dayIn(range.to, timeZone) : addDays(first, 6), lastData ?? first];
  const last = candidates.toSorted().at(-1) ?? first;
  const byDay = new Map(daily.map((entry) => [entry.day, entry]));
  let started = 0;
  let completed = 0;

  // Changes before the first day still count towards the totals.
  for (const entry of daily) {
    if (entry.day >= first) break;
    started += entry.started;
    completed += entry.completed;
  }

  const chartData = daysBetween(first, last).map((date) => {
    const entry = byDay.get(date);

    if (entry) {
      started += entry.started;
      completed += entry.completed;
    }

    return { date, started, completed };
  });

  return { totalScope, chartData };
};
