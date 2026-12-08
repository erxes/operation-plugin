import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AUDIT, EVENTS, TIMELINES } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal, publishEvents, recordAudit } from '#/db/core-functions.ts';
import { STATUS_TYPES, tasks } from '#/db/schema.ts';
import { notFound, refused } from '#/orpc.ts';
import { changesOf, checkDates, DateInput, Id, IdList, Priority } from '#/modules/shared.ts';
import { firstStatusOf, getStatus } from '#/modules/statuses/statuses.ts';
import { queueRemoval } from '#/modules/discord/cleanup.ts';
import { queueIssueCreate, queueIssueSync } from '#/modules/github/queue.ts';
import { checkTags } from '#/modules/tags/tags.ts';
import { lockTeam } from '#/modules/teams/service.ts';
import {
  publishFirstAssignee,
  publishTaskChanges,
  publishTaskCreated,
  taskLink,
} from './events.ts';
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

/** Who makes the change: a member, an automation acting for one, or GitHub (no `userId`). */
export type Actor = { orgId: string; userId?: string; agentKeyId?: string };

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
});

export const NewTask = TaskFields.partial().extend({ teamId: Id, name: TaskFields.shape.name });

export type NewTask = z.infer<typeof NewTask>;

/** The fields' values `create` checked through core come with the task it inserts. */
type CheckedNew = NewTask & { propertiesData?: Record<string, unknown> };

export const TaskChanges = TaskFields.partial().extend({ teamId: Id.optional() });

export type TaskChanges = z.infer<typeof TaskChanges>;

/** Field values are set only once core has checked them: `setProperties`. */
type CheckedChanges = TaskChanges & { propertiesData?: Record<string, unknown> };

/** Where a task comes from besides a member's form. */
type CreateOptions = {
  /** A triage accepted as the task: it keeps the triage's `id` and `createdBy`. */
  from?: { id: string; createdBy: string | null };
  /** An import: Discord hears nothing of the tasks, as a flood of cards helps nobody. */
  skipDiscord?: true;
};

/**
 * Without a status a task starts in the team's first to-do status (a task
 * from triage in its backlog).
 */
export const createTask = async (
  tx: Tx,
  actor: Actor,
  input: CheckedNew,
  { from, skipDiscord }: CreateOptions = {},
) => {
  checkDates(input.startDate, input.targetDate);
  await lockTeam(tx, input.teamId);
  await checkTags(tx, input.tagIds);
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
      createdBy: (from ? from.createdBy : null) ?? actor.userId ?? null,
    })
    .returning();

  if (!task) throw notFound('task');

  await publishTaskCreated(tx, actor, task);
  await publishFirstAssignee(tx, actor, task, { discord: !skipDiscord });
  await queueIssueCreate(tx, task);

  await liveSignal(tx, actor.orgId, 'tasks');

  return task;
};

/**
 * Moving a task to another team gives it that team's next number and its
 * status of the same type, and takes it out of its cycle. A due date inside
 * one of the team's open cycles puts the task in that cycle.
 */
export const updateTask = async (tx: Tx, actor: Actor, id: string, input: CheckedChanges) => {
  const before = await getTask(tx, id);

  checkDates(
    input.startDate === undefined ? before.startDate : input.startDate,
    input.targetDate === undefined ? before.targetDate : input.targetDate,
  );
  await checkTags(tx, input.tagIds);
  const changes: Partial<typeof tasks.$inferInsert> = { ...changesOf(input) };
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

  const [task] = await tx.update(tasks).set(changes).where(eq(tasks.id, id)).returning();

  if (!task) throw notFound('task');

  await publishTaskChanges(tx, actor, task, before);
  await queueIssueSync(tx, [task]);

  await liveSignal(tx, actor.orgId, 'tasks', `task.${id}`);

  return task;
};

/** Deletes the tasks; returns the ids it deleted. */
export const removeTasks = async (
  tx: Tx,
  actor: { orgId: string; userId: string },
  ids: string[],
) => {
  await queueRemoval(tx, actor.orgId, ids);

  const rows = await tx
    .delete(tasks)
    .where(inArray(tasks.id, ids))
    .returning({ id: tasks.id, name: tasks.name });

  const removed = rows.map((row) => row.id);

  if (removed.length === 0) return removed;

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
    .returning({ id: tasks.id, name: tasks.name });

  // The cycle job moves them, not a member.
  await publishEvents(
    tx,
    moved.map((task) => ({
      orgId,
      type: EVENTS.taskChanged,
      payload: { taskId: task.id, field: 'cycleId', before: fromCycleId, after: toCycleId },
      summary: `Moved ${task.name} to the next cycle`,
      entityType: TIMELINES.task,
      entityId: task.id,
      link: taskLink(task.id),
    })),
  );

  return moved.map((row) => row.id);
};
