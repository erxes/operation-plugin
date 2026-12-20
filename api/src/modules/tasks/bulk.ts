import { and, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { milestones, projects, STATUS_TYPES, tasks } from '#/db/schema.ts';
import { queueIssueSync } from '#/modules/github/queue.ts';
import { inOrder } from '#/lib/sequence.ts';
import { notFound, refused } from '#/orpc.ts';
import { checkCycle, statusFor } from './queries.ts';
import { publishTaskChanges } from './events.ts';
import { type Actor, type Task, TaskFields } from './service.ts';
import { changesOf, checkDates, IdList } from '#/modules/shared.ts';
import { checkTags } from '#/modules/tags/tags.ts';

/** What the list's selection can change on many tasks at once; tags are added or taken off. */
export const BulkChanges = TaskFields.pick({
  statusId: true,
  priority: true,
  assigneeId: true,
  projectId: true,
  cycleId: true,
  milestoneId: true,
  estimatePoint: true,
  startDate: true,
  targetDate: true,
})
  .partial()
  .extend({ addTagIds: IdList.optional(), removeTagIds: IdList.optional() });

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

  for (const task of before) {
    checkDates(
      input.startDate === undefined ? task.startDate : input.startDate,
      input.targetDate === undefined ? task.targetDate : input.targetDate,
    );
  }

  await checkTags(tx, input.addTagIds);

  if (input.statusId) {
    const status = await statusFor(tx, onlyTeam(before), input.statusId, 0);

    extra.statusType = status.type;

    // Out of triage, a snooze no longer applies.
    if (status.type !== STATUS_TYPES.triage) extra.snoozedUntil = null;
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

/** Ids as a `text[]` literal; drizzle spreads a bare array into a list. */
const textArray = (ids: string[]) =>
  sql`array[${sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  )}]::text[]`;

/** The tags with `add` appended and `remove` taken off, in their order, each once. */
const retag = (add: string[] = [], remove: string[] = []) =>
  add.length || remove.length
    ? {
        tagIds: sql<string[]>`array(
          select tag from unnest(${tasks.tagIds} || ${textArray(add)}) with ordinality as each(tag, position)
          where tag <> all(${textArray(remove)})
          group by tag order by min(position)
        )`,
      }
    : {};

/**
 * Applies `input` to every task in `ids` the organisation has, in a few
 * set-based statements, with the events and live signals `updateTask`
 * records for one. Returns the tasks as they are now.
 */
export const updateTasks = async (tx: Tx, actor: Actor, ids: string[], input: BulkChanges) => {
  changesOf(input);

  // Locked, in id order so two bulk changes can't deadlock: a task can't move
  // team or go away between these checks and the update, so the events and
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

  const { addTagIds, removeTagIds, ...fields } = input;

  const after = await tx
    .update(tasks)
    .set({ ...fields, ...extra, ...retag(addTagIds, removeTagIds) })
    .where(inArray(tasks.id, found))
    .returning();

  const previous = new Map(before.map((task) => [task.id, task]));

  // Each event reads the tasks the previous one's completion checks saw, and
  // its dedupe key; they publish one after another on this transaction.
  await inOrder(after, async (task) => {
    const was = previous.get(task.id);

    if (was) await publishTaskChanges(tx, actor, task, was);
  });

  await queueIssueSync(tx, after);
  await liveSignal(tx, actor.orgId, 'tasks', ...found.map((id) => `task.${id}`));

  return after;
};
