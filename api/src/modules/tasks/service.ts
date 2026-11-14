import { and, eq, gte, lte, max, sql } from 'drizzle-orm';
import { z } from 'zod';
import { EVENTS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal, publishEvent, subjectOf } from '#/db/core-functions.ts';
import {
  activities,
  cycles,
  milestones,
  notes,
  projects,
  STATUS_TYPES,
  tasks,
  teams,
} from '#/db/schema.ts';
import { notFound, refused } from '#/orpc.ts';
import { recordActivity, recordChanges } from '#/modules/activities/activities.ts';
import { DateInput, Id, IdList, Priority } from '#/modules/shared.ts';
import { firstStatusOf, getStatus } from '#/modules/statuses/statuses.ts';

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

export const getTask = async (tx: Tx, orgId: string, id: string) => {
  const [task] = await tx
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.orgId, orgId)));

  if (!task) throw notFound('task');

  return task;
};

/** The next number in a team. Locks the team row, so two tasks never share one. */
const nextNumber = async (tx: Tx, teamId: string) => {
  await tx.select({ id: teams.id }).from(teams).where(eq(teams.id, teamId)).for('update');
  const [row] = await tx
    .select({ number: max(tasks.number) })
    .from(tasks)
    .where(eq(tasks.teamId, teamId));

  return (row?.number ?? 0) + 1;
};

const statusFor = async (
  tx: Tx,
  orgId: string,
  teamId: string,
  statusId: string | undefined,
  type: number,
) => {
  if (!statusId) {
    const status = await firstStatusOf(tx, teamId, type);

    if (!status) throw refused('The team has no status for new tasks');

    return status;
  }

  const status = await getStatus(tx, orgId, statusId);

  if (status.teamId !== teamId) throw refused("The status isn't one of the team's");

  return status;
};

const checkProject = async (
  tx: Tx,
  orgId: string,
  projectId: string | null | undefined,
  teamId: string,
) => {
  if (!projectId) return;

  const [project] = await tx
    .select({ teamIds: projects.teamIds })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.orgId, orgId)));

  if (!project) throw notFound('project');
  if (!project.teamIds.includes(teamId)) throw refused("The task's team isn't in the project");
};

const checkCycle = async (
  tx: Tx,
  orgId: string,
  cycleId: string | null | undefined,
  teamId: string,
) => {
  if (!cycleId) return;

  const [cycle] = await tx
    .select({ teamId: cycles.teamId, isCompleted: cycles.isCompleted })
    .from(cycles)
    .where(and(eq(cycles.id, cycleId), eq(cycles.orgId, orgId)));

  if (!cycle) throw notFound('cycle');
  if (cycle.teamId !== teamId) throw refused("The cycle isn't the team's");
  if (cycle.isCompleted) throw refused("A completed cycle can't take tasks");
};

const checkMilestone = async (
  tx: Tx,
  orgId: string,
  milestoneId: string | null | undefined,
  projectId: string | null | undefined,
) => {
  if (!milestoneId) return;

  const [milestone] = await tx
    .select({ projectId: milestones.projectId })
    .from(milestones)
    .where(and(eq(milestones.id, milestoneId), eq(milestones.orgId, orgId)));

  if (!milestone) throw notFound('milestone');
  if (milestone.projectId !== projectId) throw refused("The milestone isn't in the task's project");
};

const link = (task: Task) => `/operation/team/${task.teamId}/tasks/${task.id}`;

const assigned = (tx: Tx, actor: Actor, task: Task) =>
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
  await checkProject(tx, actor.orgId, input.projectId, input.teamId);
  await checkCycle(tx, actor.orgId, input.cycleId, input.teamId);
  await checkMilestone(tx, actor.orgId, input.milestoneId, input.projectId);

  const status = await statusFor(
    tx,
    actor.orgId,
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
  const before = await getTask(tx, actor.orgId, id);
  const changes: Partial<typeof tasks.$inferInsert> = { ...input };
  const teamId = input.teamId ?? before.teamId;
  const movesTeam = teamId !== before.teamId;
  const projectId = input.projectId === undefined ? before.projectId : input.projectId;

  if (movesTeam) {
    const status = input.statusId
      ? await statusFor(tx, actor.orgId, teamId, input.statusId, before.statusType)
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
    await statusFor(tx, actor.orgId, teamId, input.statusId, before.statusType);
  }

  if (movesTeam || input.projectId !== undefined)
    await checkProject(tx, actor.orgId, projectId, teamId);
  if (input.cycleId) await checkCycle(tx, actor.orgId, input.cycleId, teamId);

  // A task leaving its project leaves the project's milestone too.
  if (
    input.projectId !== undefined &&
    input.projectId !== before.projectId &&
    input.milestoneId === undefined
  ) {
    changes.milestoneId = null;
  }

  if (input.milestoneId) await checkMilestone(tx, actor.orgId, input.milestoneId, projectId);

  const statusChanged = changes.statusId !== undefined && changes.statusId !== before.statusId;

  if (statusChanged && changes.statusId) {
    const status = await getStatus(tx, actor.orgId, changes.statusId);

    changes.statusType = status.type;
    changes.statusChangedAt = new Date();
  }

  if (input.targetDate && input.cycleId === undefined && !movesTeam) {
    const [cycle] = await tx
      .select({ id: cycles.id })
      .from(cycles)
      .where(
        and(
          eq(cycles.teamId, teamId),
          eq(cycles.isCompleted, false),
          lte(cycles.startDate, input.targetDate),
          gte(cycles.endDate, input.targetDate),
        ),
      )
      .limit(1);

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

  if (statusChanged) {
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

    if (
      task.statusType === STATUS_TYPES.completed &&
      before.statusType !== STATUS_TYPES.completed
    ) {
      await publishEvent(tx, {
        ...event,
        type: EVENTS.taskCompleted,
        dedupeKey: `task:${task.id}:completed:${task.updatedAt.getTime()}`,
      });
    }
  }

  await liveSignal(tx, actor.orgId, 'tasks', `task.${id}`);

  return task;
};

/** Deletes the task with its notes and history. */
export const removeTask = async (tx: Tx, actor: Actor, id: string) => {
  const task = await getTask(tx, actor.orgId, id);

  await tx.delete(notes).where(and(eq(notes.orgId, actor.orgId), eq(notes.contentId, id)));
  await tx
    .delete(activities)
    .where(and(eq(activities.orgId, actor.orgId), eq(activities.contentId, id)));
  await tx.delete(tasks).where(eq(tasks.id, id));
  await liveSignal(tx, actor.orgId, 'tasks', `task.${id}`);

  return task;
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
        eq(tasks.orgId, orgId),
        eq(tasks.cycleId, fromCycleId),
        sql`${tasks.statusType} not in (${STATUS_TYPES.completed}, ${STATUS_TYPES.cancelled})`,
      ),
    )
    .returning({ id: tasks.id });

  for (const { id } of moved) {
    await recordActivity(tx, {
      orgId,
      contentId: id,
      module: 'CYCLE',
      action: 'CHANGED',
      newValue: toCycleId,
      previousValue: fromCycleId,
      createdBy: 'system',
    });
  }

  return moved.map((row) => row.id);
};
