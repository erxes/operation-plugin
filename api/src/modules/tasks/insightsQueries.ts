import {
  and,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  notInArray,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { orgDay } from '#/db/orgDay.ts';
import { STATUS_TYPES, tasks } from '#/db/schema.ts';
import { addDays } from './repeatDays.ts';

/** What an insights question narrows to: days, and optionally a team, project, cycle or people. */
export type InsightsFilter = {
  from: string;
  to: string;
  teamId?: string | undefined;
  projectId?: string | undefined;
  cycleId?: string | undefined;
  assigneeIds?: string[] | undefined;
  timeZone?: string | undefined;
};

const scope = sql`coalesce(nullif(${tasks.estimatePoint}, 0), 1)`;
const completed = eq(tasks.statusType, STATUS_TYPES.completed);

const closedCounts = {
  completed: sql<number>`count(*) filter (where ${completed})::int`,
  cancelled: sql<number>`count(*) filter (where ${tasks.statusType} = ${STATUS_TYPES.cancelled})::int`,
  completedScope: sql<number>`coalesce(sum(${scope}) filter (where ${completed}), 0)::int`,
  /** Days from created to completed, half the completed tasks faster and half slower. */
  leadDays: sql<
    number | null
  >`round((percentile_cont(0.5) within group (order by extract(epoch from (${tasks.statusChangedAt} - ${tasks.createdAt})) / 86400) filter (where ${completed}))::numeric, 1)::float8`,
};

/** The Monday of the week `day` falls in. */
const mondayOf = (day: string) =>
  addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));

const weeksBetween = (from: string, to: string) => {
  const weeks: string[] = [];

  for (let week = mondayOf(from); week <= to; week = addDays(week, 7)) weeks.push(week);

  return weeks;
};

/** The filter's conditions: the tasks it covers, and those of them closed within its days. */
const conditionsOf = (filter: InsightsFilter) => {
  const dayOf = (column: SQL) =>
    filter.timeZone ? sql`(${column} at time zone ${filter.timeZone})::date` : orgDay(column);

  const within = (day: SQL) =>
    and(gte(day, sql`${filter.from}::date`), lte(day, sql`${filter.to}::date`));

  const scoped = and(
    filter.teamId ? eq(tasks.teamId, filter.teamId) : undefined,
    filter.projectId ? eq(tasks.projectId, filter.projectId) : undefined,
    filter.cycleId ? eq(tasks.cycleId, filter.cycleId) : undefined,
    filter.assigneeIds?.length ? inArray(tasks.assigneeId, filter.assigneeIds) : undefined,
  );

  const createdDay = dayOf(sql`${tasks.createdAt}`);
  const closedDay = dayOf(sql`${tasks.statusChangedAt}`);

  return {
    scoped,
    createdDay,
    closedDay,
    created: and(scoped, within(createdDay)),
    closed: and(
      scoped,
      inArray(tasks.statusType, [STATUS_TYPES.completed, STATUS_TYPES.cancelled]),
      isNotNull(tasks.statusChangedAt),
      within(closedDay),
    ),
  };
};

/** Tasks created and closed in each week of the filter's days, weeks without any as zeros. */
const weeksOf = async (tx: Tx, filter: InsightsFilter) => {
  const where = conditionsOf(filter);

  // By position: the time zone is a parameter, so each mention of the week is its own expression
  // to Postgres.
  const created = await tx
    .select({
      week: sql<string>`to_char(date_trunc('week', ${where.createdDay}), 'YYYY-MM-DD')`,
      count: sql<number>`count(*)::int`,
    })
    .from(tasks)
    .where(where.created)
    .groupBy(sql`1`);

  const closed = await tx
    .select({
      week: sql<string>`to_char(date_trunc('week', ${where.closedDay}), 'YYYY-MM-DD')`,
      ...closedCounts,
    })
    .from(tasks)
    .where(where.closed)
    .groupBy(sql`1`);

  const [totals] = await tx.select(closedCounts).from(tasks).where(where.closed);
  const createdBy = new Map(created.map((row) => [row.week, row.count]));
  const closedBy = new Map(closed.map((row) => [row.week, row]));

  return {
    weeks: weeksBetween(filter.from, filter.to).map((week) => ({
      week,
      created: createdBy.get(week) ?? 0,
      completed: closedBy.get(week)?.completed ?? 0,
      cancelled: closedBy.get(week)?.cancelled ?? 0,
      completedScope: closedBy.get(week)?.completedScope ?? 0,
      leadDays: closedBy.get(week)?.leadDays ?? null,
    })),
    totals: {
      created: created.reduce((sum, row) => sum + row.count, 0),
      completed: totals?.completed ?? 0,
      cancelled: totals?.cancelled ?? 0,
      completedScope: totals?.completedScope ?? 0,
      leadDays: totals?.leadDays ?? null,
    },
  };
};

type AssigneeRow = {
  assigneeId: string | null;
  completed: number;
  completedScope: number;
  leadDays: number | null;
  open: number;
};

/**
 * Per assignee, what they completed within the days and what is open on them now; most scope
 * completed first. Someone with only cancelled tasks has nothing to show.
 */
const assigneesOf = async (tx: Tx, filter: InsightsFilter) => {
  const where = conditionsOf(filter);

  const done = await tx
    .select({
      assigneeId: tasks.assigneeId,
      completed: closedCounts.completed,
      completedScope: closedCounts.completedScope,
      leadDays: closedCounts.leadDays,
    })
    .from(tasks)
    .where(where.closed)
    .groupBy(tasks.assigneeId);

  const open = await tx
    .select({ assigneeId: tasks.assigneeId, open: sql<number>`count(*)::int` })
    .from(tasks)
    .where(
      and(
        where.scoped,
        isNull(tasks.archivedAt),
        notInArray(tasks.statusType, [
          STATUS_TYPES.completed,
          STATUS_TYPES.cancelled,
          STATUS_TYPES.triage,
        ]),
      ),
    )
    .groupBy(tasks.assigneeId);

  const people = new Map<string | null, AssigneeRow>(
    done.map((row) => [row.assigneeId, { ...row, open: 0 }]),
  );

  for (const row of open) {
    const known = people.get(row.assigneeId) ?? {
      assigneeId: row.assigneeId,
      completed: 0,
      completedScope: 0,
      leadDays: null,
      open: 0,
    };

    people.set(row.assigneeId, { ...known, open: row.open });
  }

  return [...people.values()]
    .filter((row) => row.completed > 0 || row.open > 0)
    .toSorted((a, b) => b.completedScope - a.completedScope || b.open - a.open);
};

export const insightsOf = async (tx: Tx, filter: InsightsFilter) => ({
  ...(await weeksOf(tx, filter)),
  assignees: await assigneesOf(tx, filter),
});
