import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AUDIT, EVENTS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal, publishEvent, recordAudit, subjectOf } from '#/db/core-functions.ts';
import { activities, STATUS_TYPES, tasks } from '#/db/schema.ts';
import { notFound, refused } from '#/orpc.ts';
import { recordActivities, recordChanges, removeTrail } from '#/modules/activities/activities.ts';
import { DateInput, Id, IdList, Priority } from '#/modules/shared.ts';
import { firstStatusOf, getStatus } from '#/modules/statuses/statuses.ts';
import { completionEvents } from './completion.ts';
import {
  checkCycle,
  checkMilestone,
  checkProject,
  getTask,
  nextNumber,
  openCycleOn,
  statusFor,
} from './queries.ts';

export type Task = typeof tasks.$inferSelect;

/** Who makes the change: a member, or an automation acting for one. */
export type Actor = { orgId: string; userId: string };

export const TaskFields = z.object({
  name: z.string().trim().min(1).max(500),
  description: z.string().max(200_000).nullable(),
  statusId: Id,
  priority: Priority,
  assigneeId: Id.nullable(),
  tagIds: IdList,
  customerId: Id.nullable(),
  companyId: Id.nullable(),
  startDate: DateInput.nullable(),
  targetDate: DateInput.nullable(),
  cycleId: Id.nullable(),
  projectId: Id.nullable(),
  milestoneId: Id.nullable(),
  estimatePoint: z.number().int().min(0).max(1000).nullable(),
  propertiesData: z.record(z.string(), z.unknown()),
});

export const NewTask = TaskFields.partial().extend({ teamId: Id, name: TaskFields.shape.name });

export type NewTask = z.infer<typeof NewTask>;

export const TaskChanges = TaskFields.partial().extend({ teamId: Id.optional() });

export type TaskChanges = z.infer<typeof TaskChanges>;

const link = (task: Task) => `/operation/team/${task.teamId}/tasks/${task.id}`;

export const assigned = (tx: Tx, actor: Actor, task: Task) =>
  publishEvent(tx, {
    orgId: actor.orgId,
    type: EVENTS.taskAssigned,
    payload: { task },
    actorUserId: actor.userId,
    entity: { type: 'operation.task', id: task.id },
    link: link(task),
    dedupeKey: `task:${task.id}:assigned:${task.assigneeId}:${task.updatedAt.getTime()}`,
    // Assigning yourself sends no notification.
    notify:
      task.assigneeId && task.assigneeId !== actor.userId
        ? { userIds: [task.assigneeId], title: `${task.name} is assigned to you`, link: link(task) }
        : undefined,
  });

/** A status change, and a task newly completed. */
export const statusChangedEvents = async (tx: Tx, actor: Actor, task: Task, before: Task) => {
  const event = {
    orgId: actor.orgId,
    payload: { task, previousStatusId: before.statusId },
    actorUserId: actor.userId,
    entity: { type: 'operation.task', id: task.id },
    link: link(task),
  };

  await publishEvent(tx, {
    ...event,
    type: EVENTS.taskStatusChanged,
    dedupeKey: `task:${task.id}:status:${task.statusId}:${task.updatedAt.getTime()}`,
  });

  if (task.statusType === STATUS_TYPES.completed && before.statusType !== STATUS_TYPES.completed) {
    await publishEvent(tx, {
      ...event,
      type: EVENTS.taskCompleted,
      dedupeKey: `task:${task.id}:completed:${task.updatedAt.getTime()}`,
    });
    await completionEvents(tx, actor, task);
  }
};

/**
 * Without a status a task starts in the team's first to-do status (a task
 * from triage in its backlog). `id` and `createdBy` keep a triage's.
 */
export const createTask = async (
  tx: Tx,
  actor: Actor,
  input: NewTask,
  from?: { id: string; createdBy: string | null; fromTriage: true },
) => {
  await checkProject(tx, input.projectId, input.teamId);
  await checkCycle(tx, input.cycleId, input.teamId);
  await checkMilestone(tx, input.milestoneId, input.projectId);

  const status = await statusFor(
    tx,
    input.teamId,
    input.statusId,
    from ? STATUS_TYPES.backlog : STATUS_TYPES.unstarted,
  );

  const [task] = await tx
    .insert(tasks)
    .values({
      ...input,
      ...(from && { id: from.id }),
      orgId: actor.orgId,
      number: await nextNumber(tx, input.teamId),
      statusId: status.id,
      statusType: status.type,
      statusChangedAt: new Date(),
      createdBy: from ? (from.createdBy ?? actor.userId) : actor.userId,
    })
    .returning();

  if (!task) throw notFound('task');

  await publishEvent(tx, {
    orgId: actor.orgId,
    type: EVENTS.taskCreated,
    payload: { task },
    subject: subjectOf(task),
    summary: `Task ${task.name} created`,
    actorUserId: actor.userId,
    entity: { type: 'operation.task', id: task.id },
    link: link(task),
    dedupeKey: `task:${task.id}:created`,
  });

  if (task.assigneeId) await assigned(tx, actor, task);

  await liveSignal(tx, actor.orgId, 'tasks');

  return task;
};

/**
 * Moving a task to another team gives it that team's next number and its
 * status of the same type, and takes it out of its cycle. A due date inside
 * one of the team's open cycles puts the task in that cycle.
 */
export const updateTask = async (tx: Tx, actor: Actor, id: string, input: TaskChanges) => {
  const before = await getTask(tx, id);
  const changes: Partial<typeof tasks.$inferInsert> = { ...input };
  const teamId = input.teamId ?? before.teamId;
  const movesTeam = teamId !== before.teamId;
  const projectId = input.projectId === undefined ? before.projectId : input.projectId;

  if (movesTeam) {
    const status = input.statusId
      ? await statusFor(tx, teamId, input.statusId, before.statusType)
      : await firstStatusOf(tx, teamId, before.statusType);

    if (!status) throw refused('The team has no status of this type');

    changes.number = await nextNumber(tx, teamId);
    changes.statusId = status.id;
    changes.cycleId = input.cycleId ?? null;
    // Status history names the old team's statuses.
    await tx
      .delete(activities)
      .where(and(eq(activities.contentId, id), eq(activities.module, 'STATUS')));
  } else if (input.statusId && input.statusId !== before.statusId) {
    await statusFor(tx, teamId, input.statusId, before.statusType);
  }

  if (movesTeam || input.projectId !== undefined) await checkProject(tx, projectId, teamId);

  if (input.cycleId) await checkCycle(tx, input.cycleId, teamId);

  // A task leaving its project leaves the project's milestone too.
  if (
    input.projectId !== undefined &&
    input.projectId !== before.projectId &&
    input.milestoneId === undefined
  ) {
    changes.milestoneId = null;
  }

  if (input.milestoneId) await checkMilestone(tx, input.milestoneId, projectId);

  const statusChanged = changes.statusId !== undefined && changes.statusId !== before.statusId;

  if (statusChanged && changes.statusId) {
    const status = await getStatus(tx, changes.statusId);

    changes.statusType = status.type;
    changes.statusChangedAt = new Date();
  }

  if (input.targetDate && input.cycleId === undefined && !movesTeam) {
    const cycle = await openCycleOn(tx, teamId, input.targetDate);

    if (cycle && cycle.id !== before.cycleId) changes.cycleId = cycle.id;
  }

  await recordChanges(
    tx,
    { orgId: actor.orgId, contentId: id, userId: actor.userId },
    before,
    changes,
  );

  const [task] = await tx.update(tasks).set(changes).where(eq(tasks.id, id)).returning();

  if (!task) throw notFound('task');

  if (input.assigneeId && input.assigneeId !== before.assigneeId) await assigned(tx, actor, task);

  if (statusChanged) await statusChangedEvents(tx, actor, task, before);

  await liveSignal(tx, actor.orgId, 'tasks', `task.${id}`);

  return task;
};

/** Deletes the tasks with their notes and history; returns the ids it deleted. */
export const removeTasks = async (tx: Tx, actor: Actor, ids: string[]) => {
  const rows = await tx
    .delete(tasks)
    .where(inArray(tasks.id, ids))
    .returning({ id: tasks.id, name: tasks.name });

  const removed = rows.map((row) => row.id);

  if (removed.length === 0) return removed;

  await removeTrail(tx, removed);
  await recordAudit(
    tx,
    actor,
    AUDIT.taskRemoved,
    ...rows.map((row) => ({ type: 'task', id: row.id, label: row.name })),
  );
  await liveSignal(tx, actor.orgId, 'tasks', ...removed.map((id) => `task.${id}`));

  return removed;
};

/** Open tasks of a cycle move to the next one; returns their ids. */
export const moveOpenTasks = async (
  tx: Tx,
  orgId: string,
  fromCycleId: string,
  toCycleId: string,
) => {
  const moved = await tx
    .update(tasks)
    .set({ cycleId: toCycleId })
    .where(
      and(
        eq(tasks.cycleId, fromCycleId),
        sql`${tasks.statusType} not in (${STATUS_TYPES.completed}, ${STATUS_TYPES.cancelled})`,
      ),
    )
    .returning({ id: tasks.id });

  await recordActivities(
    tx,
    moved.map(({ id }) => ({
      orgId,
      contentId: id,
      module: 'CYCLE',
      action: 'CHANGED',
      newValue: toCycleId,
      previousValue: fromCycleId,
      createdBy: 'system',
    })),
  );

  return moved.map((row) => row.id);
};
