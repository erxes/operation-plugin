import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { taskSubscribers } from '#/db/taskLinks.ts';
import { reads, writes } from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';
import { getTask } from './queries.ts';

// Members who follow a task hear when its status or priority changes (`events.ts`). Its creator
// and each member it is assigned to follow it from then on; anyone can follow or stop.

/** Adds members to a task's subscribers; those already there stay as they were. */
export const subscribe = async (
  tx: Tx,
  orgId: string,
  taskId: string,
  memberIds: (string | null | undefined)[],
) => {
  const ids = [...new Set(memberIds.filter((memberId) => typeof memberId === 'string'))];

  if (ids.length === 0) return;

  await tx
    .insert(taskSubscribers)
    .values(ids.map((memberId) => ({ orgId, taskId, memberId })))
    .onConflictDoNothing();
};

/** The members subscribed to a task, first to subscribe first. */
export const subscriberIds = async (tx: Tx, taskId: string) =>
  (
    await tx
      .select({ memberId: taskSubscribers.memberId })
      .from(taskSubscribers)
      .where(eq(taskSubscribers.taskId, taskId))
      .orderBy(asc(taskSubscribers.createdAt), asc(taskSubscribers.memberId))
  ).map((row) => row.memberId);

const Subscribers = z.object({ memberIds: z.array(z.string()) });

const subscribers = reads(PERMISSIONS.taskView)
  .route({ summary: "List the members subscribed to a task's changes" })
  .input(z.object({ id: Id }))
  .output(Subscribers)
  .handler(async ({ input, context: { tx } }) => {
    await getTask(tx, input.id);

    return { memberIds: await subscriberIds(tx, input.id) };
  });

/** Following is the member's own choice, so seeing the task is enough. */
const follow = writes(PERMISSIONS.taskView)
  .route({ summary: 'Subscribe the signed-in member to a task: they hear of status and priority' })
  .input(z.object({ id: Id }))
  .output(Subscribers)
  .handler(async ({ input, context: { tx, member } }) => {
    await getTask(tx, input.id);
    await subscribe(tx, member.orgId, input.id, [member.userId]);
    await liveSignal(tx, member.orgId, `task.${input.id}`);

    return { memberIds: await subscriberIds(tx, input.id) };
  });

const unfollow = writes(PERMISSIONS.taskView)
  .route({ summary: 'Unsubscribe the signed-in member from a task' })
  .input(z.object({ id: Id }))
  .output(Subscribers)
  .handler(async ({ input, context: { tx, member } }) => {
    await getTask(tx, input.id);
    await tx
      .delete(taskSubscribers)
      .where(
        and(eq(taskSubscribers.taskId, input.id), eq(taskSubscribers.memberId, member.userId)),
      );
    await liveSignal(tx, member.orgId, `task.${input.id}`);

    return { memberIds: await subscriberIds(tx, input.id) };
  });

export const subscriberProcedures = { subscribers, subscribe: follow, unsubscribe: unfollow };
