import { and, desc, eq, getTableColumns, gte, or, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { AUDIT, PERMISSIONS } from '#/core.ts';
import { CycleStatistics, DatedChart } from '#/db/columns.ts';
import { exclusionViolation } from '#/db/client.ts';
import { liveSignal, recordAudit } from '#/db/core-functions.ts';
import { cycles, tasks } from '#/db/schema.ts';
import { notFound, refused, reads, writes } from '#/orpc.ts';
import { dayIn, totals } from '#/modules/progress.ts';
import { settingsOf } from '#/modules/settings/settings.ts';
import {
  afterCursor,
  DateInput,
  decodeCursor,
  Id,
  orderOf,
  Page,
  PageInput,
  pageOf,
  Removed,
  type SortKey,
  changesOf,
} from '#/modules/shared.ts';
import { getTask } from '#/modules/tasks/queries.ts';
import { getTeam } from '#/modules/teams/service.ts';
import { cycleLabel, publishCycleChanges, publishCycleCreated } from './events.ts';
import {
  activeCycleOf,
  cycleStatistics,
  endCycle,
  getCycle,
  lockedCycle,
  nextCycleNumber,
  startCycle,
} from './service.ts';

const { orgId, ...columns } = getTableColumns(cycles);

const Cycle = createSelectSchema(cycles, { statistics: CycleStatistics.nullable() }).omit({
  orgId: true,
});

/** A team's cycles never share a day (`operation_cycles_no_overlap`). */
const refuseOverlap = (error: unknown): never => {
  throw exclusionViolation(error) ? refused('The dates overlap another cycle of the team') : error;
};

const Fields = z.object({
  name: z.string().trim().min(1).max(200).nullable(),
  description: z.string().max(200_000).nullable(),
  startDate: DateInput,
  endDate: DateInput,
});

/** The active cycle first, then open ones by start, then ended ones. */
const KEYS: SortKey[] = [
  { column: sql`(not ${cycles.isActive})::int`, cast: 'int' },
  { column: sql`${cycles.isCompleted}::int`, cast: 'int' },
  { column: cycles.startDate, cast: 'timestamptz' },
  { column: cycles.id },
];

const cursorOf = (
  row: Pick<typeof cycles.$inferSelect, 'isActive' | 'isCompleted' | 'startDate' | 'id'>,
) => [row.isActive ? 0 : 1, row.isCompleted ? 1 : 0, row.startDate.toISOString(), row.id];

const list = reads(PERMISSIONS.cycleView)
  .route({
    summary:
      "List a team's cycles, a page at a time: the active one first, then open ones by start, then ended ones",
  })
  .input(PageInput.extend({ teamId: Id }))
  .output(Page(Cycle))
  .handler(async ({ input, context: { tx } }) => {
    const rows = await tx
      .select(columns)
      .from(cycles)
      .where(and(eq(cycles.teamId, input.teamId), afterCursor(KEYS, decodeCursor(input.cursor))))
      .orderBy(...orderOf(KEYS))
      .limit(input.limit + 1);

    return pageOf(rows, input.limit, cursorOf);
  });

/**
 * Cycles a task can go to: the active one and those to come. With `taskId`,
 * a done task's ended cycle stays in the list, so its picker shows it.
 */
const open = reads(PERMISSIONS.cycleView)
  .route({
    summary:
      "List a team's cycles a task can go to: the active one and those to come, plus the task's own cycle with taskId",
  })
  .input(z.object({ teamId: Id, taskId: Id.optional() }))
  .output(z.array(Cycle))
  .handler(async ({ input, context: { tx } }) => {
    const task = input.taskId ? await getTask(tx, input.taskId) : null;

    return tx
      .select(columns)
      .from(cycles)
      .where(
        and(
          eq(cycles.teamId, input.teamId),
          or(
            eq(cycles.isActive, true),
            and(eq(cycles.isCompleted, false), gte(cycles.startDate, new Date())),
            task?.cycleId ? eq(cycles.id, task.cycleId) : undefined,
          ),
        ),
      )
      .orderBy(...orderOf(KEYS));
  });

const get = reads(PERMISSIONS.cycleView)
  .route({ summary: 'Get one cycle by id, with its dates, number and state' })
  .input(z.object({ id: Id }))
  .output(Cycle)
  .handler(({ input, context: { tx } }) => getCycle(tx, input.id));

/** Starts today or later; a cycle starting today is active at once if the team has none. */
const create = writes(PERMISSIONS.cycleManage)
  .route({
    summary:
      "Create a team's next numbered cycle from ISO dates, starting today or later; one starting today goes active if none is",
  })
  .input(Fields.partial({ name: true, description: true }).extend({ teamId: Id }))
  .output(Cycle)
  .handler(async ({ input, context: { tx, member } }) => {
    const team = await getTeam(tx, input.teamId);

    if (!team.cycleEnabled) throw refused("The team doesn't use cycles");

    if (input.startDate > input.endDate) throw refused('The cycle must start before it ends');

    const { timezone } = await settingsOf(tx);
    const today = dayIn(new Date(), timezone);
    const first = dayIn(input.startDate, timezone);

    if (first < today) throw refused("A new cycle can't start in the past");

    const number = await nextCycleNumber(tx, team.id);

    const [cycle] = await tx
      .insert(cycles)
      .values({ ...input, orgId: member.orgId, number })
      .returning()
      .catch(refuseOverlap);

    if (!cycle) throw notFound('cycle');

    await publishCycleCreated(tx, member, cycle);
    await liveSignal(tx, member.orgId, 'cycles');

    if (first !== today || (await activeCycleOf(tx, team.id))) return cycle;

    return startCycle(tx, cycle);
  });

const update = writes(PERMISSIONS.cycleManage)
  .route({
    summary:
      "Change a cycle's name, description or ISO dates; an ended cycle can't change and dates can't overlap the team's others",
  })
  .input(Fields.partial().extend({ id: Id }))
  .output(Cycle)
  .handler(async ({ input: { id, ...fields }, context: { tx, member } }) => {
    const before = await lockedCycle(tx, id);

    if (before.isCompleted) throw refused("An ended cycle can't change");

    const range = {
      startDate: fields.startDate ?? before.startDate,
      endDate: fields.endDate ?? before.endDate,
    };

    if (range.startDate > range.endDate) throw refused('The cycle must start before it ends');

    // A started cycle keeps its past start; one still to come can't move into the past.
    if (fields.startDate && !before.isActive) {
      const { timezone } = await settingsOf(tx);

      if (dayIn(fields.startDate, timezone) < dayIn(new Date(), timezone)) {
        throw refused("A cycle that hasn't started can't start in the past");
      }
    }

    const [cycle] = await tx
      .update(cycles)
      .set(changesOf(fields))
      .where(eq(cycles.id, id))
      .returning()
      .catch(refuseOverlap);

    if (!cycle) throw notFound('cycle');

    await publishCycleChanges(tx, member, cycle, before);
    await liveSignal(tx, member.orgId, 'cycles');

    return cycle;
  });

/** Its tasks stay, without a cycle. */
const remove = writes(PERMISSIONS.cycleManage)
  .route({
    summary: 'Delete a cycle for good; its tasks stay without a cycle, and the removal is audited',
  })
  .input(z.object({ id: Id }))
  .output(Removed)
  .handler(async ({ input, context: { tx, member } }) => {
    const cycle = await getCycle(tx, input.id);

    await tx.update(tasks).set({ cycleId: null }).where(eq(tasks.cycleId, cycle.id));
    await tx.delete(cycles).where(eq(cycles.id, cycle.id));
    await recordAudit(tx, member, AUDIT.cycleRemoved, {
      type: 'cycle',
      id: cycle.id,
      label: cycleLabel(cycle),
    });
    await liveSignal(tx, member.orgId, 'cycles', 'tasks');

    return { id: input.id };
  });

const start = writes(PERMISSIONS.cycleManage)
  .route({
    summary:
      'Start a cycle now; refused if it has ended, is active, or the team has another active one',
  })
  .input(z.object({ id: Id }))
  .output(Cycle)
  .handler(async ({ input, context: { tx } }) => startCycle(tx, await lockedCycle(tx, input.id)));

const end = writes(PERMISSIONS.cycleEnd)
  .route({
    summary:
      'End a cycle early, freezing its statistics; the next cycle (or a new one) goes active and open tasks move to it',
  })
  .input(z.object({ id: Id }))
  .output(z.object({ ended: Cycle, next: Cycle, unfinishedTaskIds: z.array(z.string()) }))
  .handler(async ({ input, context: { tx, member } }) => {
    const result = await endCycle(tx, await lockedCycle(tx, input.id), member.userId);

    // Ended early by a member; the cycle job ends the others on their day.
    await recordAudit(tx, member, AUDIT.cycleEnded, {
      type: 'cycle',
      id: result.ended.id,
      label: cycleLabel(result.ended),
      changes: { unfinishedTaskIds: result.unfinishedTaskIds, nextCycleId: result.next.id },
    });

    return result;
  });

/**
 * Scope, started and completed, by assignee and project, with the daily chart; `assigneeId`
 * narrows it to one assignee's work, `null` to the unassigned work. An ended cycle answers with
 * what it froze when it ended: its open tasks have moved on, so live numbers would leave them out.
 * It froze each assignee's totals but not their charts, so a narrowed one has no chart.
 */
const progress = reads(PERMISSIONS.cycleView)
  .route({
    summary:
      "Get a cycle's scope, started and completed by assignee and project, with a daily chart; optional assigneeId narrows it",
  })
  .input(z.object({ id: Id, assigneeId: Id.nullable().optional() }))
  .output(CycleStatistics.extend({ chart: DatedChart.nullable() }))
  .handler(async ({ input, context: { tx } }) => {
    const cycle = await getCycle(tx, input.id);
    const today = dayIn(new Date(), (await settingsOf(tx)).timezone);
    const frozen = cycle.isCompleted ? cycle.statistics : null;

    if (!frozen) {
      const live = await cycleStatistics(tx, cycle, input.assigneeId);

      return { ...live, chart: { ...live.chart, today } };
    }

    if (input.assigneeId === undefined) return { ...frozen, chart: { ...frozen.chart, today } };

    const row = frozen.progressByMember.find((entry) => entry.assigneeId === input.assigneeId);

    return {
      ...frozen,
      progress: {
        totalScope: row?.totalScope ?? 0,
        totalStartedScope: row?.totalStartedScope ?? 0,
        totalCompletedScope: row?.totalCompletedScope ?? 0,
      },
      chart: null,
    };
  });

/** A team's cycles with how far each got, newest first (for the cycles page); an ended one as it froze. */
const summaries = reads(PERMISSIONS.cycleView)
  .route({
    summary: "List a team's cycles newest first, each with its total, started and completed scope",
  })
  .input(z.object({ teamId: Id }))
  .output(
    z.array(
      z.object({
        id: z.string(),
        totalScope: z.number(),
        startedScope: z.number(),
        completedScope: z.number(),
      }),
    ),
  )
  .handler(async ({ input, context: { tx } }) => {
    const rows = await tx
      .select({
        id: cycles.id,
        isCompleted: cycles.isCompleted,
        statistics: cycles.statistics,
        totalScope: totals.totalScope,
        startedScope: totals.totalStartedScope,
        completedScope: totals.totalCompletedScope,
      })
      .from(cycles)
      .leftJoin(tasks, eq(tasks.cycleId, cycles.id))
      .where(eq(cycles.teamId, input.teamId))
      .groupBy(cycles.id)
      .orderBy(desc(cycles.startDate));

    return rows.map(({ isCompleted, statistics, ...live }) =>
      isCompleted && statistics
        ? {
            id: live.id,
            totalScope: statistics.progress.totalScope,
            startedScope: statistics.progress.totalStartedScope,
            completedScope: statistics.progress.totalCompletedScope,
          }
        : live,
    );
  });

export const cycleProcedures = {
  list,
  open,
  get,
  create,
  update,
  remove,
  start,
  end,
  progress,
  summaries,
};
