import { and, asc, eq, gte, inArray, lte, max, ne, notExists, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Tx } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import type { CycleStatistics } from '#/db/columns.ts';
import { cycles, tasks, teams } from '#/db/schema.ts';
import { inOrder } from '#/lib/sequence.ts';
import { found, notFound, refused } from '#/orpc.ts';
import {
  assignedTo,
  dayIn,
  progressByAssignee,
  progressByProject,
  progressChart,
  progressOf,
} from '#/modules/progress.ts';
import { settingsOf } from '#/modules/settings/settings.ts';
import { moveOpenTasks } from '#/modules/tasks/service.ts';
import { lockTeam } from '#/modules/teams/service.ts';
import { publishCycleEnded } from './events.ts';

export type Cycle = typeof cycles.$inferSelect;

export const getCycle = async (tx: Tx, id: string) => {
  const [cycle] = await tx.select().from(cycles).where(eq(cycles.id, id));

  if (!cycle) throw notFound('cycle');

  return cycle;
};

export const checkOverlap = async (
  tx: Tx,
  teamId: string,
  range: { startDate: Date; endDate: Date },
  except?: string,
) => {
  const [other] = await tx
    .select({ id: cycles.id })
    .from(cycles)
    .where(
      and(
        eq(cycles.teamId, teamId),
        except ? ne(cycles.id, except) : undefined,
        lte(cycles.startDate, range.endDate),
        gte(cycles.endDate, range.startDate),
      ),
    )
    .limit(1);

  if (other) throw refused('The dates overlap another cycle of the team');
};

/** The team's next cycle number; locks the team so two cycles never share one. */
export const nextCycleNumber = async (tx: Tx, teamId: string) => {
  await lockTeam(tx, teamId);

  const [row] = await tx
    .select({ number: max(cycles.number) })
    .from(cycles)
    .where(eq(cycles.teamId, teamId));

  return (row?.number ?? 0) + 1;
};

/** Progress of a cycle's tasks, optionally one assignee's (`null`: the unassigned), as of now. */
export const cycleStatistics = async (
  tx: Tx,
  cycle: Cycle,
  assigneeId?: string | null,
): Promise<CycleStatistics> => {
  const { timezone } = await settingsOf(tx);
  const where = and(eq(tasks.cycleId, cycle.id), assignedTo(assigneeId));

  return {
    progress: await progressOf(tx, where),
    progressByMember: await progressByAssignee(tx, where),
    progressByProject: await progressByProject(tx, where),
    chart: await progressChart(tx, where, { from: cycle.startDate, to: cycle.endDate }, timezone),
  };
};

/** The team's active cycle, if it has one. */
export const activeCycleOf = async (tx: Tx, teamId: string) => {
  const [active] = await tx
    .select({ id: cycles.id })
    .from(cycles)
    .where(and(eq(cycles.teamId, teamId), eq(cycles.isActive, true)))
    .limit(1);

  return active;
};

/**
 * The cycle as it is once its team is locked: two members, or a member and the cycle job, act
 * on a team's cycles one after the other, and the second sees what the first did.
 */
export const lockedCycle = async (tx: Tx, id: string) => {
  const { teamId } = await getCycle(tx, id);

  await lockTeam(tx, teamId);

  return getCycle(tx, id);
};

/** Starts a cycle, unless the team has another active one. Lock the team first (`lockedCycle`). */
export const startCycle = async (tx: Tx, cycle: Cycle) => {
  if (cycle.isActive) throw refused('The cycle is active already');

  if (cycle.isCompleted) throw refused('The cycle has ended');

  if (await activeCycleOf(tx, cycle.teamId)) throw refused('Another cycle of the team is active');

  const [started] = await tx
    .update(cycles)
    .set({ isActive: true })
    .where(eq(cycles.id, cycle.id))
    .returning();

  await liveSignal(tx, cycle.orgId, 'cycles');

  return found(started, 'cycle');
};

/**
 * The days right after a cycle, as many as it had, in the organisation's time zone: from the day
 * after its last day, at the same time of day.
 */
const followingDays = async (tx: Tx, cycle: Cycle) => {
  const { timezone } = await settingsOf(tx);
  const local = (date: Date) => sql`(${date.toISOString()}::timestamptz at time zone ${timezone})`;
  const days = sql`(${local(cycle.endDate)}::date - ${local(cycle.startDate)}::date)`;

  const [dates] = await tx
    .select({
      startDate: sql`(${local(cycle.endDate)} + interval '1 day') at time zone ${timezone}`.mapWith(
        cycles.startDate,
      ),
      endDate:
        sql`(${local(cycle.endDate)} + (${days} + 1) * interval '1 day') at time zone ${timezone}`.mapWith(
          cycles.endDate,
        ),
    })
    .from(sql`(select 1) as one`);

  if (!dates) throw notFound('cycle');

  return dates;
};

/**
 * Ends a cycle with its statistics frozen. The team's next cycle becomes
 * active, or, if there is none, a new one as long as this one; open tasks
 * move to it. Lock the team first (`lockedCycle`).
 */
export const endCycle = async (tx: Tx, cycle: Cycle, userId?: string) => {
  if (cycle.isCompleted) throw refused('The cycle has ended already');

  const statistics = await cycleStatistics(tx, cycle);

  const [ended] = await tx
    .update(cycles)
    .set({ isCompleted: true, isActive: false, statistics })
    .where(eq(cycles.id, cycle.id))
    .returning();

  let [next] = await tx
    .select()
    .from(cycles)
    .where(and(eq(cycles.teamId, cycle.teamId), eq(cycles.isCompleted, false)))
    .orderBy(asc(cycles.startDate))
    .limit(1);

  if (next) {
    [next] = await tx
      .update(cycles)
      .set({ isActive: true })
      .where(eq(cycles.id, next.id))
      .returning();
  } else {
    [next] = await tx
      .insert(cycles)
      .values({
        orgId: cycle.orgId,
        teamId: cycle.teamId,
        number: await nextCycleNumber(tx, cycle.teamId),
        ...(await followingDays(tx, cycle)),
        isActive: true,
      })
      .returning();
  }

  if (!next || !ended) throw notFound('cycle');

  const unfinishedTaskIds = await moveOpenTasks(tx, cycle.orgId, cycle.id, next.id);

  await tx.update(cycles).set({ unfinishedTaskIds }).where(eq(cycles.id, cycle.id));
  await publishCycleEnded(tx, { orgId: cycle.orgId, userId }, ended, next, unfinishedTaskIds);
  await liveSignal(tx, cycle.orgId, 'cycles', 'tasks');

  return { ended: { ...ended, unfinishedTaskIds }, next, unfinishedTaskIds };
};

/**
 * What the daily check does for one organisation, by its time zone: ends
 * active cycles whose last day has passed, then starts cycles whose first day
 * has come. Safe to run any number of times a day.
 */
export const checkCycles = async (tx: Tx, now = new Date()) => {
  const { timezone } = await settingsOf(tx);
  const today = dayIn(now, timezone);

  const localDay = (column: typeof cycles.endDate | typeof cycles.startDate) =>
    sql`to_char(${column} at time zone ${timezone}, 'YYYY-MM-DD')`;

  // Teams that switched cycles off keep their cycles as they are.
  const inCycleTeams = inArray(
    cycles.teamId,
    tx.select({ id: teams.id }).from(teams).where(eq(teams.cycleEnabled, true)),
  );

  const toEnd = await tx
    .select()
    .from(cycles)
    .where(
      and(
        inCycleTeams,
        eq(cycles.isActive, true),
        eq(cycles.isCompleted, false),
        sql`${localDay(cycles.endDate)} < ${today}`,
      ),
    );

  // One at a time: ending a cycle activates or creates the team's next one. A member may have
  // ended it since it was read.
  await inOrder(toEnd, async ({ id }) => {
    const cycle = await lockedCycle(tx, id);

    if (!cycle.isCompleted) await endCycle(tx, cycle);
  });

  // The earliest due cycle of each team that has no active cycle now.
  const active = alias(cycles, 'active');

  const due = tx
    .selectDistinctOn([cycles.teamId], { id: cycles.id })
    .from(cycles)
    .where(
      and(
        inCycleTeams,
        eq(cycles.isActive, false),
        eq(cycles.isCompleted, false),
        sql`${localDay(cycles.startDate)} <= ${today}`,
        notExists(
          tx
            .select({ id: active.id })
            .from(active)
            .where(
              and(
                eq(active.teamId, cycles.teamId),
                eq(active.isActive, true),
                eq(active.isCompleted, false),
              ),
            ),
        ),
      ),
    )
    .orderBy(cycles.teamId, asc(cycles.startDate), asc(cycles.id));

  const started = await tx
    .update(cycles)
    .set({ isActive: true })
    .where(inArray(cycles.id, due))
    .returning({ orgId: cycles.orgId });

  const [first] = started;

  if (first) await liveSignal(tx, first.orgId, 'cycles');

  return { ended: toEnd.length, started: started.length };
};
