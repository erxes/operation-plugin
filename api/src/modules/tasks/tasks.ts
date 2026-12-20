import { FilterParam } from '@erxes/plugin-sdk/filter';
import { and, eq, gt, ilike, inArray, isNotNull, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { core, PERMISSIONS, TIMELINES } from '#/core.ts';
import { withOrg } from '#/db/client.ts';
import { STATUS_TYPES, tasks } from '#/db/schema.ts';
import {
  checkNewProperties,
  FieldValues,
  FieldValuesPatch,
  patchProperties,
  PropertiesPatch,
  valuesOf,
} from '#/modules/properties.ts';
import { notFound, reads, writes, writesThroughCore } from '#/orpc.ts';
import { contains, Id, IdList, Removed } from '#/modules/shared.ts';
import { BulkChanges, updateTasks } from './bulk.ts';
import { getTask } from './queries.ts';
import { Task } from './schemas.ts';
import { createTask, NewTask, removeTasks, TaskChanges, updateTask } from './service.ts';
import { filterSql } from './taskFilter.ts';

/**
 * What the page fixes (its team, project or cycle, "My tasks", a contact's tasks), then the
 * member's filter and search from the list's bar.
 */
export const TaskFilter = z.object({
  teamId: Id.optional(),
  projectId: Id.optional(),
  cycleId: Id.optional(),
  /** "My tasks": the ones assigned to the signed-in member, or the ones they created. */
  mine: z.enum(['assigned', 'created']).optional(),
  /** A customer's or company's Tasks tab: tasks for any of these customers or companies. */
  customerIds: IdList.optional(),
  companyIds: IdList.optional(),
  /** A customer's or company's Connect panel: tasks not linked to them yet. */
  excludeCustomerId: Id.optional(),
  excludeCompanyId: Id.optional(),
  /** The bar's rules (`ui/src/modules/tasks/useTaskFields.tsx`): erxes-ui's `useListFilterParams().filter`. */
  filter: FilterParam.optional(),
  search: z.string().trim().max(200).optional(),
  /** A task's sub-tasks. */
  parentId: Id.optional(),
  /** Only archived tasks; without it, only the rest. */
  archived: z.boolean().optional(),
});

export type TaskFilter = z.infer<typeof TaskFilter>;

/** The triage inbox: requests waiting now, or those snoozed until later. */
export type Inbox = 'waiting' | 'snoozed';

/** Requests waiting in triage stay out of every list but the inbox (`triage.ts`). */
const inTriage = (inbox: Inbox | undefined) => {
  if (!inbox) return ne(tasks.statusType, STATUS_TYPES.triage);

  const asleep = gt(tasks.snoozedUntil, sql`now()`);

  return and(
    eq(tasks.statusType, STATUS_TYPES.triage),
    inbox === 'snoozed' ? asleep : sql`not coalesce(${asleep}, false)`,
  );
};

export const taskConditions = (
  userId: string,
  filter: TaskFilter,
  inbox?: Inbox,
): SQL | undefined =>
  and(
    inTriage(inbox),
    filter.archived ? isNotNull(tasks.archivedAt) : isNull(tasks.archivedAt),
    filter.search ? ilike(tasks.name, contains(filter.search)) : undefined,
    filter.parentId ? eq(tasks.parentId, filter.parentId) : undefined,
    // A project's view shows the tasks of all its teams.
    filter.teamId && !filter.projectId ? eq(tasks.teamId, filter.teamId) : undefined,
    filter.projectId ? eq(tasks.projectId, filter.projectId) : undefined,
    filter.cycleId ? eq(tasks.cycleId, filter.cycleId) : undefined,
    filter.mine === 'assigned' ? eq(tasks.assigneeId, userId) : undefined,
    filter.mine === 'created' ? eq(tasks.createdBy, userId) : undefined,
    filter.customerIds || filter.companyIds
      ? or(
          filter.customerIds?.length ? inArray(tasks.customerId, filter.customerIds) : undefined,
          filter.companyIds?.length ? inArray(tasks.companyId, filter.companyIds) : undefined,
          sql`false`,
        )
      : undefined,
    filter.excludeCustomerId
      ? sql`${tasks.customerId} is distinct from ${filter.excludeCustomerId}`
      : undefined,
    filter.excludeCompanyId
      ? sql`${tasks.companyId} is distinct from ${filter.excludeCompanyId}`
      : undefined,
    filter.filter ? filterSql(filter.filter, { userId, teamId: filter.teamId }) : undefined,
  );

const get = reads(PERMISSIONS.taskView)
  .route({ summary: 'Get one task by id' })
  .input(z.object({ id: Id }))
  .output(Task)
  .handler(({ input, context: { tx } }) => getTask(tx, input.id));

const create = writesThroughCore(PERMISSIONS.taskCreate)
  .route({
    summary:
      "Create a task in a team, numbered next, in the team's first to-do status unless given; notifies the assignee",
  })
  .input(NewTask.extend({ propertiesData: FieldValuesPatch.default({}) }))
  .output(Task)
  .handler(async ({ input, context: { member } }) => {
    // Core checks the fields' values before the task gets them, as its own create forms do.
    const propertiesData = await checkNewProperties(member, {
      recordType: TIMELINES.task,
      patch: input.propertiesData,
      appliesTo: {
        team: [input.teamId],
        project: input.projectId ? [input.projectId] : [],
      },
      check: (ask) => core.forOrg(member.orgId).dataValues.check(ask),
    });

    return withOrg(member.orgId, (tx) => createTask(tx, member, { ...input, propertiesData }));
  });

const update = writes(PERMISSIONS.taskUpdate)
  .route({
    summary:
      'Change one task; moving team renumbers it and leaves its cycle, a new assignee is notified, a linked GitHub issue syncs',
  })
  .input(TaskChanges.extend({ id: Id }))
  .output(Task)
  .handler(({ input: { id, ...changes }, context: { tx, member } }) =>
    updateTask(tx, member, id, changes),
  );

const remove = writes(PERMISSIONS.taskRemove)
  .route({ summary: 'Delete one task for good and record it in the audit log' })
  .input(z.object({ id: Id }))
  .output(Removed)
  .handler(async ({ input, context: { tx, member } }) => {
    const [id] = await removeTasks(tx, member, [input.id]);

    if (!id) throw notFound('task');

    return { id };
  });

/** Several tasks at once from the list's selection. */
const removeMany = writes(PERMISSIONS.taskRemove)
  .route({
    summary:
      'Delete up to 100 tasks for good, record them in the audit log, and return the deleted ids',
  })
  .input(z.object({ ids: z.array(Id).min(1).max(100) }))
  .output(z.object({ ids: z.array(z.string()) }))
  .handler(async ({ input, context: { tx, member } }) => {
    return { ids: await removeTasks(tx, member, input.ids) };
  });

/** The same changes to several tasks from the list's selection. */
const updateMany = writes(PERMISSIONS.taskUpdate)
  .route({
    summary:
      'Set status, priority, assignee, project, cycle, milestone, estimate or dates, or add and remove tags, on up to 200 tasks; status or cycle needs one team',
  })
  .input(z.object({ ids: z.array(Id).min(1).max(200), changes: BulkChanges }))
  .output(z.array(Task))
  .handler(({ input: { ids, changes }, context: { tx, member } }) =>
    updateTasks(tx, member, ids, changes),
  );

/** The task's Data Extensions values by field id, for its Fields tab. */
const properties = reads(PERMISSIONS.taskView)
  .route({ summary: "Get a task's field values, keyed by field id" })
  .input(z.object({ id: Id }))
  .output(FieldValues)
  .handler(async ({ input, context: { tx } }) =>
    valuesOf((await getTask(tx, input.id)).propertiesData),
  );

/** Changes field values once core has checked them; answers the task's values. */
const setProperties = writesThroughCore(PERMISSIONS.taskUpdate)
  .route({
    summary: "Change a task's field values after core checks them, and return all its values",
  })
  .input(PropertiesPatch)
  .output(FieldValues)
  .handler(({ input: { id, patch }, context: { member } }) =>
    patchProperties(
      member,
      {
        recordType: TIMELINES.task,
        patch,
        check: (input) => core.forOrg(member.orgId).dataValues.check(input),
      },
      {
        read: async (tx) => {
          const task = await getTask(tx, id);

          return {
            data: task.propertiesData,
            appliesTo: { team: [task.teamId], project: task.projectId ? [task.projectId] : [] },
          };
        },
        save: async (tx, propertiesData) =>
          (await updateTask(tx, member, id, { propertiesData })).propertiesData,
      },
    ),
  );

export const taskProcedures = {
  get,
  create,
  update,
  updateMany,
  remove,
  removeMany,
  properties,
  setProperties,
};
