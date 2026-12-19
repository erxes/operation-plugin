import { and, eq, inArray, sql, type AnyColumn } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { STATUS_TYPES, tasks } from '#/db/schema.ts';
import { taskRelations } from '#/db/taskLinks.ts';
import { notFound, reads, refused } from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';

/** Done or cancelled. */
export const isClosed = (statusType: number) =>
  statusType === STATUS_TYPES.completed || statusType === STATUS_TYPES.cancelled;

const closedSql = (column: AnyColumn) =>
  sql`${column} in (${STATUS_TYPES.completed}, ${STATUS_TYPES.cancelled})`;

/**
 * `parentId` can be `taskId`'s parent: it exists, and it isn't the task or one of its sub-tasks
 * (a loop). A new task (`taskId` null) can go under any task.
 */
export const checkParent = async (tx: Tx, taskId: string | null, parentId: string | null) => {
  if (!parentId) return;

  if (parentId === taskId) throw refused("A task can't be its own sub-task");

  // The parent and its parents, up to the top; a loop there would stop at `union`.
  const chain = await tx.execute<{ id: string }>(sql`
    with recursive up(id, parent_id) as (
      select ${tasks.id}, ${tasks.parentId} from ${tasks} where ${tasks.id} = ${parentId}
      union
      select t.id, t.parent_id from ${tasks} t join up on t.id = up.parent_id
    )
    select id from up
  `);

  if (chain.rows.length === 0) throw notFound('parent task');

  if (taskId && chain.rows.some((row) => row.id === taskId)) {
    throw refused("A task can't go under one of its own sub-tasks");
  }
};

/** The task and every sub-task below it, at any depth. */
export const withDescendants = async (tx: Tx, ids: string[]) => {
  if (ids.length === 0) return [];

  const rows = await tx.execute<{ id: string }>(sql`
    with recursive down(id) as (
      select ${tasks.id} from ${tasks} where ${inArray(tasks.id, ids)}
      union
      select t.id from ${tasks} t join down on t.parent_id = down.id
    )
    select id from down
  `);

  return rows.rows.map((row) => row.id);
};

const blocker = alias(tasks, 'blocker');

const Summary = z.object({
  id: z.string(),
  subTasks: z.number(),
  /** Sub-tasks done or cancelled. */
  subTasksClosed: z.number(),
  /** Open tasks blocking this one. */
  blockedBy: z.number(),
});

/** What a row shows beside a task: its sub-tasks' progress, and whether it is blocked. */
const summaries = reads(PERMISSIONS.taskView)
  .route({
    summary: 'For up to 200 tasks: how many sub-tasks, how many closed, and open tasks blocking it',
  })
  .input(z.object({ ids: z.array(Id).min(1).max(200) }))
  .output(z.array(Summary))
  .handler(async ({ input, context: { tx } }) => {
    const children = await tx
      .select({
        id: tasks.parentId,
        subTasks: sql<number>`count(*)::int`,
        subTasksClosed: sql<number>`(count(*) filter (where ${closedSql(tasks.statusType)}))::int`,
      })
      .from(tasks)
      .where(inArray(tasks.parentId, input.ids))
      .groupBy(tasks.parentId);

    const blocks = await tx
      .select({ id: taskRelations.relatedId, blockedBy: sql<number>`count(*)::int` })
      .from(taskRelations)
      .innerJoin(blocker, eq(blocker.id, taskRelations.taskId))
      .where(
        and(
          eq(taskRelations.type, 'blocks'),
          inArray(taskRelations.relatedId, input.ids),
          sql`not ${closedSql(blocker.statusType)}`,
        ),
      )
      .groupBy(taskRelations.relatedId);

    const childrenOf = new Map(children.map((row) => [row.id, row]));
    const blockedOf = new Map(blocks.map((row) => [row.id, row.blockedBy]));

    return [...new Set(input.ids)].map((id) => ({
      id,
      subTasks: childrenOf.get(id)?.subTasks ?? 0,
      subTasksClosed: childrenOf.get(id)?.subTasksClosed ?? 0,
      blockedBy: blockedOf.get(id) ?? 0,
    }));
  });

export const familyProcedures = { summaries };
