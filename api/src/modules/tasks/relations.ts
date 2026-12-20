import { and, asc, eq, or } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal, publishEvents } from '#/db/core-functions.ts';
import { STATUS_TYPES, tasks } from '#/db/schema.ts';
import { taskRelations } from '#/db/taskLinks.ts';
import { notFound, reads, refused, writes } from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';
import { firstStatusOf } from '#/modules/statuses/statuses.ts';
import { aboutTask } from './events.ts';
import { isClosed } from './family.ts';
import { getTask } from './queries.ts';
import { type Actor, updateTask } from './service.ts';

// Two tasks relate once, one way round: `blocks` and `duplicate` read from `taskId` to
// `relatedId`. Each side sees the relation in its own words: what blocks one is "blocked by" on
// the other.

/** A relation as one of its two tasks sees it. */
const SIDES = ['blocks', 'blocked_by', 'related', 'duplicate', 'duplicated_by'] as const;

/** What a member asks for from the task they are on. */
const NewRelation = z.enum(['blocks', 'blocked_by', 'related', 'duplicate']);

const Relation = z.object({
  id: z.string(),
  type: z.enum(SIDES),
  task: z.object({
    id: z.string(),
    teamId: z.string(),
    number: z.number(),
    name: z.string(),
    statusId: z.string(),
    statusType: z.number(),
    archivedAt: z.date().nullable(),
  }),
});

type Side = (typeof SIDES)[number];

const sideOf = (type: 'blocks' | 'related' | 'duplicate', mine: boolean): Side => {
  if (type === 'related') return 'related';

  if (type === 'blocks') return mine ? 'blocks' : 'blocked_by';

  return mine ? 'duplicate' : 'duplicated_by';
};

/** Every relation of a task, from its side, oldest first. */
const relationsOf = async (tx: Tx, taskId: string) => {
  const rows = await tx
    .select({
      id: taskRelations.id,
      type: taskRelations.type,
      taskId: taskRelations.taskId,
      task: {
        id: tasks.id,
        teamId: tasks.teamId,
        number: tasks.number,
        name: tasks.name,
        statusId: tasks.statusId,
        statusType: tasks.statusType,
        archivedAt: tasks.archivedAt,
      },
    })
    .from(taskRelations)
    .innerJoin(
      tasks,
      or(
        and(eq(taskRelations.taskId, taskId), eq(tasks.id, taskRelations.relatedId)),
        and(eq(taskRelations.relatedId, taskId), eq(tasks.id, taskRelations.taskId)),
      ),
    )
    .orderBy(asc(taskRelations.createdAt), asc(taskRelations.id));

  return rows.map((row) => ({
    id: row.id,
    type: sideOf(row.type, row.taskId === taskId),
    task: row.task,
  }));
};

const PHRASES = {
  blocks: 'blocks',
  related: 'is related to',
  duplicate: 'is a duplicate of',
} as const;

/** On both tasks' timelines, in the stored direction: "A blocks B". */
const publishRelation = async (
  tx: Tx,
  actor: Actor,
  relation: { type: keyof typeof PHRASES; from: Task; to: Task },
  removed: boolean,
) => {
  const words = `${relation.from.name} ${PHRASES[relation.type]} ${relation.to.name}`;

  await publishEvents(
    tx,
    (
      [
        [relation.from, relation.to],
        [relation.to, relation.from],
      ] as const
    ).map(([task, other]) =>
      aboutTask(actor, task, {
        type: removed ? EVENTS.taskUnrelated : EVENTS.taskRelated,
        payload: { relationType: relation.type, otherTaskId: other.id },
        summary: removed ? `No longer: ${words}` : words,
      }),
    ),
  );
};

type Task = Awaited<ReturnType<typeof getTask>>;

/** A duplicate is closed as cancelled, in its team's first cancelled status, if it has one. */
const closeDuplicate = async (tx: Tx, actor: Actor, task: Task) => {
  if (isClosed(task.statusType)) return;

  const cancelled = await firstStatusOf(tx, task.teamId, STATUS_TYPES.cancelled);

  if (cancelled) await updateTask(tx, actor, task.id, { statusId: cancelled.id });
};

const relations = reads(PERMISSIONS.taskView)
  .route({ summary: "List a task's relations: blocks, blocked by, related, duplicate of or by" })
  .input(z.object({ id: Id }))
  .output(z.array(Relation))
  .handler(async ({ input, context: { tx } }) => {
    await getTask(tx, input.id);

    return relationsOf(tx, input.id);
  });

/**
 * Relates two tasks, replacing a relation they already had. Marking a task a duplicate cancels
 * it.
 */
export const relateTasks = async (
  tx: Tx,
  actor: Actor & { userId: string },
  task: Task,
  other: Task,
  asked: z.infer<typeof NewRelation>,
) => {
  if (task.id === other.id) throw refused("A task can't relate to itself");

  const [from, to] = asked === 'blocked_by' ? [other, task] : [task, other];
  const type = asked === 'blocked_by' ? 'blocks' : asked;

  await tx
    .delete(taskRelations)
    .where(
      or(
        and(eq(taskRelations.taskId, task.id), eq(taskRelations.relatedId, other.id)),
        and(eq(taskRelations.taskId, other.id), eq(taskRelations.relatedId, task.id)),
      ),
    );
  await tx.insert(taskRelations).values({
    orgId: actor.orgId,
    taskId: from.id,
    relatedId: to.id,
    type,
    createdBy: actor.userId,
  });

  await publishRelation(tx, actor, { type, from, to }, false);

  if (type === 'duplicate') await closeDuplicate(tx, actor, task);

  await liveSignal(tx, actor.orgId, 'tasks', `task.${task.id}`, `task.${other.id}`);
};

const relate = writes(PERMISSIONS.taskUpdate)
  .route({
    summary:
      'Relate a task to another (blocks, blocked by, related, duplicate), replacing their old relation; a duplicate is cancelled',
  })
  .input(z.object({ id: Id, relatedId: Id, type: NewRelation }))
  .output(z.array(Relation))
  .handler(async ({ input, context: { tx, member } }) => {
    const task = await getTask(tx, input.id);

    await relateTasks(tx, member, task, await getTask(tx, input.relatedId), input.type);

    return relationsOf(tx, task.id);
  });

const unrelate = writes(PERMISSIONS.taskUpdate)
  .route({ summary: "Remove one of a task's relations" })
  .input(z.object({ id: Id, relationId: Id }))
  .output(z.array(Relation))
  .handler(async ({ input, context: { tx, member } }) => {
    const [removed] = await tx
      .delete(taskRelations)
      .where(
        and(
          eq(taskRelations.id, input.relationId),
          or(eq(taskRelations.taskId, input.id), eq(taskRelations.relatedId, input.id)),
        ),
      )
      .returning();

    if (!removed) throw notFound('relation');

    const from = await getTask(tx, removed.taskId);
    const to = await getTask(tx, removed.relatedId);

    await publishRelation(tx, member, { type: removed.type, from, to }, true);
    await liveSignal(tx, member.orgId, 'tasks', `task.${from.id}`, `task.${to.id}`);

    return relationsOf(tx, input.id);
  });

export const relationProcedures = { relations, relate, unrelate };
