import { eq, gt, inArray, min, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { tasks } from '#/db/schema.ts';
import { notFound, refused, writes } from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';
import { getTask } from './queries.ts';
import { Task } from './schemas.ts';

// The manual order is one number per task across the organisation, smallest first, so every
// list in manual order agrees. A dropped task takes the midpoint of its new neighbours.

/** Closer neighbours than this make room first: doubles lose the midpoint after ~50 halvings. */
const MIN_GAP = 1e-6;

/** Above every task: where a new one goes. */
export const topOrder = async (tx: Tx) => {
  const [row] = await tx.select({ first: min(tasks.sortOrder) }).from(tasks);

  return (row?.first ?? 1) - 1;
};

/** The neighbours' orders, by id; a missing one is refused. */
const ordersOf = async (tx: Tx, ids: string[]) => {
  const rows = ids.length
    ? await tx
        .select({ id: tasks.id, sortOrder: tasks.sortOrder })
        .from(tasks)
        .where(inArray(tasks.id, ids))
    : [];

  const orders = new Map(rows.map((row) => [row.id, row.sortOrder]));

  for (const id of ids) if (!orders.has(id)) throw notFound('task');

  return orders;
};

/**
 * The order between the task above (`after`) and the one below (`before`). Neighbours too close,
 * or tied, push the lower one and everything under the upper one down by one first.
 */
const placeBetween = async (
  tx: Tx,
  after: number | undefined,
  below: { id: string; order: number } | undefined,
) => {
  if (after === undefined && below === undefined) return undefined;

  if (after === undefined) return (below?.order ?? 0) - 1;

  if (below === undefined) return after + 1;

  if (below.order < after) throw refused('The task below must come after the task above');

  if (below.order - after >= MIN_GAP) return (after + below.order) / 2;

  await tx
    .update(tasks)
    .set({ sortOrder: sql`${tasks.sortOrder} + 1`, updatedAt: sql`${tasks.updatedAt}` })
    .where(or(gt(tasks.sortOrder, after), eq(tasks.id, below.id)));

  return after + 0.5;
};

const move = writes(PERMISSIONS.taskUpdate)
  .route({
    summary:
      'Put a task in the manual order between the task above it (afterId) and the one below it (beforeId)',
  })
  .input(z.object({ id: Id, afterId: Id.nullable(), beforeId: Id.nullable() }))
  .output(Task)
  .handler(async ({ input: { id, afterId, beforeId }, context: { tx, member } }) => {
    if (id === afterId || id === beforeId) throw refused('A task cannot sit next to itself');

    if (afterId !== null && afterId === beforeId) {
      throw refused('The task below must come after the task above');
    }

    await getTask(tx, id);

    const orders = await ordersOf(
      tx,
      [afterId, beforeId].filter((each) => each !== null),
    );

    const sortOrder = await placeBetween(
      tx,
      afterId === null ? undefined : orders.get(afterId),
      beforeId === null ? undefined : { id: beforeId, order: orders.get(beforeId) ?? 0 },
    );

    const [task] =
      sortOrder === undefined
        ? [await getTask(tx, id)]
        : await tx
            .update(tasks)
            // Reordering isn't a change to the task: it keeps its last-updated time.
            .set({ sortOrder, updatedAt: sql`${tasks.updatedAt}` })
            .where(eq(tasks.id, id))
            .returning();

    if (!task) throw notFound('task');

    await liveSignal(tx, member.orgId, 'tasks', `task.${id}`);

    return task;
  });

export const orderProcedures = { move };
