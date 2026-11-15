import {
  and,
  arrayOverlaps,
  eq,
  getTableColumns,
  gt,
  gte,
  ilike,
  isNull,
  lt,
  lte,
  sql,
  type SQL,
} from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { cycles, milestones, projects, statuses, STATUS_TYPES, tasks } from '#/db/schema.ts';
import { notFound, refused, reads, writes } from '#/orpc.ts';
import {
  afterCursor,
  contains,
  DateInput,
  decodeCursor,
  Id,
  IdList,
  orderOf,
  Page,
  PageInput,
  pageOf,
  Priority,
  Removed,
  type SortKey,
} from '#/modules/shared.ts';
import { BulkChanges, updateTasks } from './bulk.ts';
import { getTask } from './queries.ts';
import { Task } from './schemas.ts';
import { createTask, NewTask, removeTasks, TaskChanges, updateTask } from './service.ts';

const { orgId, ...columns } = getTableColumns(tasks);

/** Counting stops here, as core's lists do: the UI shows "10,000+". */
const COUNT_CAP = 10_000;

const Range = z
  .object({ from: DateInput.optional(), to: DateInput.optional() })
  .refine((range) => !range.from || !range.to || range.from <= range.to, 'from must be before to');

const CycleWindow = z.enum(['none', 'current', 'previous', 'upcoming', 'anyPast', 'anyFuture']);

export const TaskFilter = z.object({
  search: z.string().trim().max(200).optional(),
  teamId: Id.optional(),
  statusId: Id.optional(),
  statusType: z.number().int().min(1).max(5).optional(),
  priority: Priority.optional(),
  /** A member id, or `none` for unassigned tasks. */
  assigneeId: Id.optional(),
  /** The signed-in member's tasks. */
  mine: z.boolean().optional(),
  createdBy: Id.optional(),
  cycleId: Id.optional(),
  cycle: CycleWindow.optional(),
  /** A project id, or `none` for tasks outside projects. */
  projectId: Id.optional(),
  milestoneId: Id.optional(),
  estimatePoint: z.number().int().min(0).optional(),
  tagIds: IdList.optional(),
  customerId: Id.optional(),
  companyId: Id.optional(),
  projectStatus: z.number().int().min(1).max(5).optional(),
  projectPriority: Priority.optional(),
  projectLeadId: Id.optional(),
  projectMilestoneName: z.string().trim().max(200).optional(),
  startDate: Range.optional(),
  targetDate: Range.optional(),
  createdAt: Range.optional(),
  updatedAt: Range.optional(),
  /** Completed in this range. */
  completedAt: Range.optional(),
});

export type TaskFilter = z.infer<typeof TaskFilter>;

const within = (column: Parameters<typeof gte>[0], range: z.infer<typeof Range> | undefined) =>
  range
    ? and(
        range.from ? gte(column, range.from) : undefined,
        range.to ? lte(column, range.to) : undefined,
      )
    : undefined;

const cycleWindow = (window: z.infer<typeof CycleWindow>, teamId: string | undefined) => {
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

export const taskConditions = (userId: string, filter: TaskFilter): SQL | undefined => {
  // Priority 0 ("no priority") is a filter too, so test for presence.
  const byProject =
    filter.projectStatus !== undefined ||
    filter.projectPriority !== undefined ||
    filter.projectLeadId !== undefined;

  // A project's view shows the tasks of all its teams.
  const inProject = filter.projectId && filter.projectId !== 'none';

  return and(
    filter.search ? ilike(tasks.name, contains(filter.search)) : undefined,
    filter.teamId && !inProject ? eq(tasks.teamId, filter.teamId) : undefined,
    filter.statusId ? eq(tasks.statusId, filter.statusId) : undefined,
    filter.statusType ? eq(tasks.statusType, filter.statusType) : undefined,
    filter.priority === undefined ? undefined : eq(tasks.priority, filter.priority),
    filter.assigneeId === 'none'
      ? isNull(tasks.assigneeId)
      : filter.assigneeId
        ? eq(tasks.assigneeId, filter.assigneeId)
        : undefined,
    filter.mine ? eq(tasks.assigneeId, userId) : undefined,
    filter.createdBy ? eq(tasks.createdBy, filter.createdBy) : undefined,
    filter.cycleId ? eq(tasks.cycleId, filter.cycleId) : undefined,
    filter.cycle ? cycleWindow(filter.cycle, filter.teamId) : undefined,
    filter.projectId === 'none'
      ? isNull(tasks.projectId)
      : inProject
        ? eq(tasks.projectId, filter.projectId ?? '')
        : undefined,
    filter.milestoneId ? eq(tasks.milestoneId, filter.milestoneId) : undefined,
    filter.estimatePoint === undefined ? undefined : eq(tasks.estimatePoint, filter.estimatePoint),
    filter.tagIds?.length ? arrayOverlaps(tasks.tagIds, filter.tagIds) : undefined,
    filter.customerId ? eq(tasks.customerId, filter.customerId) : undefined,
    filter.companyId ? eq(tasks.companyId, filter.companyId) : undefined,
    byProject
      ? sql`${tasks.projectId} in (select ${projects.id} from ${projects} where ${and(
          filter.projectStatus ? eq(projects.status, filter.projectStatus) : undefined,
          filter.projectPriority === undefined
            ? undefined
            : eq(projects.priority, filter.projectPriority),
          filter.projectLeadId ? eq(projects.leadId, filter.projectLeadId) : undefined,
        )})`
      : undefined,
    filter.projectMilestoneName
      ? sql`${tasks.projectId} in (select ${milestones.projectId} from ${milestones} where ${ilike(milestones.name, contains(filter.projectMilestoneName))})`
      : undefined,
    within(tasks.startDate, filter.startDate),
    within(tasks.targetDate, filter.targetDate),
    within(tasks.createdAt, filter.createdAt),
    within(tasks.updatedAt, filter.updatedAt),
    filter.completedAt
      ? and(
          eq(tasks.statusType, STATUS_TYPES.completed),
          within(tasks.statusChangedAt, filter.completedAt),
        )
      : undefined,
  );
};

/**
 * `status` (default): grouped by status type (in progress, todo, backlog,
 * done, cancelled), then the team's status order, newest change first.
 */
const SORTS = {
  status: [
    { column: tasks.statusType },
    { column: sql`${statuses.order}`, cast: 'int' },
    { column: sql`lower(${statuses.name})` },
    { column: tasks.updatedAt, desc: true, cast: 'timestamptz' },
    { column: tasks.id, desc: true },
  ],
  updated: [
    { column: tasks.updatedAt, desc: true, cast: 'timestamptz' },
    { column: tasks.id, desc: true },
  ],
  created: [
    { column: tasks.createdAt, desc: true, cast: 'timestamptz' },
    { column: tasks.id, desc: true },
  ],
} satisfies Record<string, SortKey[]>;

const list = reads(PERMISSIONS.taskView)
  .input(
    TaskFilter.extend(PageInput.shape).extend({
      sort: z.enum(['status', 'updated', 'created']).default('status'),
    }),
  )
  .output(Page(Task).extend({ totalCount: z.number(), totalCapped: z.boolean() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const keys = SORTS[input.sort];
    const where = taskConditions(member.userId, input);

    const rows = await tx
      .select({
        task: columns,
        statusOrder: statuses.order,
        statusName: sql<string>`lower(${statuses.name})`,
      })
      .from(tasks)
      .innerJoin(statuses, eq(statuses.id, tasks.statusId))
      .where(and(where, afterCursor(keys, decodeCursor(input.cursor))))
      .orderBy(...orderOf(keys))
      .limit(input.limit + 1);

    const counted = tx
      .select({ one: sql`1` })
      .from(tasks)
      .where(where)
      .limit(COUNT_CAP + 1);

    const [count] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(counted.as('counted'));

    const total = count?.total ?? 0;

    const page = pageOf(rows, input.limit, ({ task, statusOrder, statusName }) =>
      input.sort === 'status'
        ? [task.statusType, statusOrder, statusName, task.updatedAt.toISOString(), task.id]
        : [(input.sort === 'updated' ? task.updatedAt : task.createdAt).toISOString(), task.id],
    );

    return {
      items: page.items.map((row) => row.task),
      nextCursor: page.nextCursor,
      totalCount: Math.min(total, COUNT_CAP),
      totalCapped: total > COUNT_CAP,
    };
  });

const get = reads(PERMISSIONS.taskView)
  .input(z.object({ id: Id }))
  .output(Task)
  .handler(({ input, context: { tx } }) => getTask(tx, input.id));

const create = writes(PERMISSIONS.taskCreate)
  .input(NewTask)
  .output(Task)
  .handler(({ input, context: { tx, member } }) => createTask(tx, member, input));

const update = writes(PERMISSIONS.taskUpdate)
  .input(TaskChanges.extend({ id: Id }))
  .output(Task)
  .handler(({ input: { id, ...changes }, context: { tx, member } }) => {
    if (Object.keys(changes).length === 0) throw refused('Nothing to change');

    return updateTask(tx, member, id, changes);
  });

const remove = writes(PERMISSIONS.taskRemove)
  .input(z.object({ id: Id }))
  .output(Removed)
  .handler(async ({ input, context: { tx, member } }) => {
    const [id] = await removeTasks(tx, member, [input.id]);

    if (!id) throw notFound('task');

    return { id };
  });

/** Several tasks at once from the list's selection. */
const removeMany = writes(PERMISSIONS.taskRemove)
  .input(z.object({ ids: z.array(Id).min(1).max(100) }))
  .output(z.object({ ids: z.array(z.string()) }))
  .handler(async ({ input, context: { tx, member } }) => {
    return { ids: await removeTasks(tx, member, input.ids) };
  });

/** The same changes to several tasks from the list's selection. */
const updateMany = writes(PERMISSIONS.taskUpdate)
  .input(z.object({ ids: z.array(Id).min(1).max(200), changes: BulkChanges }))
  .output(z.array(Task))
  .handler(({ input: { ids, changes }, context: { tx, member } }) => {
    if (Object.keys(changes).length === 0) throw refused('Nothing to change');

    return updateTasks(tx, member, ids, changes);
  });

export const taskProcedures = { list, get, create, update, updateMany, remove, removeMany };
