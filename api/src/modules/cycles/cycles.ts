import { and, desc, eq, gte, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { cycles, tasks } from '#/db/schema.ts';
import { found, notFound, refused, reads, writes } from '#/orpc.ts';
import { dayIn } from '#/modules/progress.ts';
import { settingsOf } from '#/modules/settings/settings.ts';
import {
  afterCursor,
  DateInput,
  decodeCursor,
  Id,
  orderOf,
  PageInput,
  pageOf,
  type SortKey,
} from '#/modules/shared.ts';
import { getTask } from '#/modules/tasks/service.ts';
import { getTeam } from '#/modules/teams/teams.ts';
import {
  checkOverlap,
  cycleStatistics,
  endCycle,
  getCycle,
  nextCycleNumber,
  startCycle,
} from './service.ts';

const Fields = z.object({
  name: z.string().trim().min(1).max(200),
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

const cursorOf = (row: typeof cycles.$inferSelect) => [
  row.isActive ? 0 : 1,
  row.isCompleted ? 1 : 0,
  row.startDate.toISOString(),
  row.id,
];

const list = reads()
  .input(PageInput.extend({ teamId: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    const rows = await tx
      .select()
      .from(cycles)
      .where(
        and(
          eq(cycles.orgId, member.orgId),
          eq(cycles.teamId, input.teamId),
          afterCursor(KEYS, decodeCursor(input.cursor)),
        ),
      )
      .orderBy(...orderOf(KEYS))
      .limit(input.limit + 1);

    return pageOf(rows, input.limit, cursorOf);
  });

/**
 * Cycles a task can go to: the active one and those to come. With `taskId`,
 * a done task's ended cycle stays in the list, so its picker shows it.
 */
const open = reads()
  .input(z.object({ teamId: Id, taskId: Id.optional() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const task = input.taskId ? await getTask(tx, member.orgId, input.taskId) : null;

    return tx
      .select()
      .from(cycles)
      .where(
        and(
          eq(cycles.orgId, member.orgId),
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

const get = reads()
  .input(z.object({ id: Id }))
  .handler(({ input, context: { tx, member } }) => getCycle(tx, member.orgId, input.id));

/** Starts today or later; a cycle starting today is active at once if the team has none. */
const create = writes(PERMISSIONS.cycleManage)
  .input(Fields.partial({ name: true, description: true }).extend({ teamId: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    const team = await getTeam(tx, member.orgId, input.teamId);

    if (!team.cycleEnabled) throw refused("The team doesn't use cycles");
    if (input.startDate > input.endDate) throw refused('The cycle must start before it ends');

    const { timezone } = await settingsOf(tx, member.orgId);
    const today = dayIn(new Date(), timezone);
    const first = dayIn(input.startDate, timezone);

    if (first < today) throw refused("A new cycle can't start in the past");

    await checkOverlap(tx, team.id, input);
    const number = await nextCycleNumber(tx, team.id);
    const [cycle] = await tx
      .insert(cycles)
      .values({ ...input, orgId: member.orgId, number, name: input.name ?? `Cycle ${number}` })
      .returning();

    if (!cycle) throw notFound('cycle');

    await liveSignal(tx, member.orgId, 'cycles');

    if (first !== today) return cycle;

    return (await startCycle(tx, cycle).catch(() => cycle)) ?? cycle;
  });

const update = writes(PERMISSIONS.cycleManage)
  .input(Fields.partial().extend({ id: Id }))
  .handler(async ({ input: { id, ...fields }, context: { tx, member } }) => {
    const before = await getCycle(tx, member.orgId, id);

    if (before.isCompleted) throw refused("An ended cycle can't change");

    const range = {
      startDate: fields.startDate ?? before.startDate,
      endDate: fields.endDate ?? before.endDate,
    };

    if (range.startDate > range.endDate) throw refused('The cycle must start before it ends');

    await checkOverlap(tx, before.teamId, range, id);
    const [cycle] = await tx.update(cycles).set(fields).where(eq(cycles.id, id)).returning();

    await liveSignal(tx, member.orgId, 'cycles');

    return found(cycle, 'cycle');
  });

/** Its tasks stay, without a cycle. */
const remove = writes(PERMISSIONS.cycleManage)
  .input(z.object({ id: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    await getCycle(tx, member.orgId, input.id);
    await tx.delete(cycles).where(eq(cycles.id, input.id));
    await liveSignal(tx, member.orgId, 'cycles', 'tasks');

    return { id: input.id };
  });

const start = writes(PERMISSIONS.cycleManage)
  .input(z.object({ id: Id }))
  .handler(async ({ input, context: { tx, member } }) =>
    startCycle(tx, await getCycle(tx, member.orgId, input.id)),
  );

const end = writes(PERMISSIONS.cycleEnd)
  .input(z.object({ id: Id }))
  .handler(async ({ input, context: { tx, member } }) =>
    endCycle(tx, await getCycle(tx, member.orgId, input.id)),
  );

/**
 * Scope, started and completed, by assignee and project, with the daily
 * chart. An ended cycle answers with what it froze when it ended.
 */
const progress = reads()
  .input(z.object({ id: Id, assigneeId: Id.optional() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const cycle = await getCycle(tx, member.orgId, input.id);

    if (cycle.isCompleted && cycle.statistics && !input.assigneeId) return cycle.statistics;

    return cycleStatistics(tx, cycle, input.assigneeId);
  });

/** A team's cycles with how far each got, newest first (for the cycles page). */
const summaries = reads()
  .input(z.object({ teamId: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    const scope = sql`coalesce(nullif(${tasks.estimatePoint}, 0), 1)`;

    return tx
      .select({
        id: cycles.id,
        totalScope: sql<number>`coalesce(sum(${scope}) filter (where ${tasks.statusType} <> 5), 0)::int`,
        completedScope: sql<number>`coalesce(sum(${scope}) filter (where ${tasks.statusType} = 4), 0)::int`,
      })
      .from(cycles)
      .leftJoin(tasks, eq(tasks.cycleId, cycles.id))
      .where(and(eq(cycles.orgId, member.orgId), eq(cycles.teamId, input.teamId)))
      .groupBy(cycles.id)
      .orderBy(desc(cycles.startDate));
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
