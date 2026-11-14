import { and, eq, inArray, isNull, ne, or } from 'drizzle-orm';
import type { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { milestones, projects, tasks } from '#/db/schema.ts';
import { inOrder } from '#/lib/sequence.ts';
import { notFound, refused } from '#/orpc.ts';
import { changeEntries, recordActivities } from '#/modules/activities/activities.ts';
import { checkCycle, statusFor } from './queries.ts';
import { type Actor, assigned, statusChangedEvents, type Task, TaskFields } from './service.ts';

/** What the list's selection can change on many tasks at once. */
export const BulkChanges = TaskFields.pick({
  statusId: true,
  priority: true,
  assigneeId: true,
  projectId: true,
  cycleId: true,
  milestoneId: true,
}).partial();

export type BulkChanges = z.infer<typeof BulkChanges>;

/** A status or cycle belongs to one team, so changing it needs the tasks of one team. */
const onlyTeam = (before: Task[]) => {
  const teamIds = new Set(before.map((task) => task.teamId));

  if (teamIds.size > 1) throw refused('Pick tasks of one team to change their status or cycle');

  return before[0]?.teamId ?? '';
};

/** Checks each change against every task, as `updateTask` does for one. */
const checkChanges = async (tx: Tx, before: Task[], input: BulkChanges) => {
  const extra: Partial<typeof tasks.$inferInsert> = {};

  if (input.statusId) {
    const status = await statusFor(tx, onlyTeam(before), input.statusId, 0);

    extra.statusType = status.type;
  }

  if (input.cycleId) await checkCycle(tx, input.cycleId, onlyTeam(before));

  if (input.projectId) {
    const [project] = await tx
      .select({ teamIds: projects.teamIds })
      .from(projects)
      .where(eq(projects.id, input.projectId));

    if (!project) throw notFound('project');

    if (before.some((task) => !project.teamIds.includes(task.teamId))) {
      throw refused("A task's team isn't in the project");
    }
  }

  if (input.milestoneId) {
    const [milestone] = await tx
      .select({ projectId: milestones.projectId })
      .from(milestones)
      .where(eq(milestones.id, input.milestoneId));

    if (!milestone) throw notFound('milestone');

    // A null project clears it, so only a project left out keeps the task's own.
    const outside = before.some(
      (task) =>
        milestone.projectId !== (input.projectId === undefined ? task.projectId : input.projectId),
    );

    if (outside) throw refused("The milestone isn't in the tasks' project");
  }

  return extra;
};

/**
 * Applies `input` to every task in `ids` the organisation has, in a few
 * set-based statements, with the history, events and live signals `updateTask`
 * records for one. Returns the tasks as they are now.
 */
export const updateTasks = async (tx: Tx, actor: Actor, ids: string[], input: BulkChanges) => {
  // Locked, in id order so two bulk changes can't deadlock: a task can't move
  // team or go away between these checks and the update, so the history and
  // signals cover exactly the tasks the update changes.
  const before = await tx
    .select()
    .from(tasks)
    .where(inArray(tasks.id, ids))
    .orderBy(tasks.id)
    .for('update');

  if (before.length === 0) return [];

  const extra = await checkChanges(tx, before, input);
  const found = before.map((task) => task.id);

  if (input.statusId) {
    await tx
      .update(tasks)
      .set({ statusChangedAt: new Date() })
      .where(and(inArray(tasks.id, found), ne(tasks.statusId, input.statusId)));
  }

  // A task leaving its project leaves the project's milestone too.
  if (input.projectId !== undefined && input.milestoneId === undefined) {
    await tx
      .update(tasks)
      .set({ milestoneId: null })
      .where(
        and(
          inArray(tasks.id, found),
          input.projectId === null
            ? undefined
            : or(isNull(tasks.projectId), ne(tasks.projectId, input.projectId)),
        ),
      );
  }

  await recordActivities(
    tx,
    before.flatMap((task) =>
      changeEntries({ orgId: actor.orgId, contentId: task.id, userId: actor.userId }, task, input),
    ),
  );

  const after = await tx
    .update(tasks)
    .set({ ...input, ...extra })
    .where(inArray(tasks.id, found))
    .returning();

  const previous = new Map(before.map((task) => [task.id, task]));

  // Each event reads the tasks the previous one's completion checks saw, and
  // its dedupe key; they publish one after another on this transaction.
  await inOrder(after, async (task) => {
    const was = previous.get(task.id);

    if (!was) return;

    if (task.assigneeId && task.assigneeId !== was.assigneeId) await assigned(tx, actor, task);

    if (task.statusId !== was.statusId) await statusChangedEvents(tx, actor, task, was);
  });

  await liveSignal(tx, actor.orgId, 'tasks', ...found.map((id) => `task.${id}`));

  return after;
};
