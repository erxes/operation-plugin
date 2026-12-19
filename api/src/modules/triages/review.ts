import { and, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { AUDIT, PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal, recordAudit } from '#/db/core-functions.ts';
import { STATUS_TYPES, triages } from '#/db/schema.ts';
import { notFound, refused, writes } from '#/orpc.ts';
import { DateInput, Id } from '#/modules/shared.ts';
import { getTask } from '#/modules/tasks/queries.ts';
import { subscribe } from '#/modules/tasks/subscribers.ts';
import { publishDeclined } from './events.ts';
import { Triage } from './schemas.ts';

// Two more ways through the inbox, as Linear has them: a request that repeats a task closes as
// its duplicate, its requester following the task; one not ready yet sleeps until a date.

const openTriage = async (tx: Tx, id: string) => {
  const [triage] = await tx.select().from(triages).where(eq(triages.id, id));

  if (!triage) throw notFound('triage request');

  if (triage.status === STATUS_TYPES.cancelled) throw refused('The request is declined already');

  return triage;
};

const markDuplicate = writes(PERMISSIONS.triageUpdate)
  .route({
    summary:
      'Decline a triage request as a duplicate of a task; its requester follows the task and hears of it',
  })
  .input(z.object({ id: Id, taskId: Id }))
  .output(Triage)
  .handler(async ({ input, context: { tx, member } }) => {
    await openTriage(tx, input.id);

    const task = await getTask(tx, input.taskId);

    const [triage] = await tx
      .update(triages)
      .set({
        status: STATUS_TYPES.cancelled,
        duplicateOfId: task.id,
        declineReason: `Duplicate of ${task.name}`,
        snoozedUntil: null,
      })
      .where(and(eq(triages.id, input.id), ne(triages.status, STATUS_TYPES.cancelled)))
      .returning();

    if (!triage) throw refused('The request is declined already');

    await subscribe(tx, member.orgId, task.id, [triage.createdBy]);
    await publishDeclined(tx, member, triage);
    await recordAudit(tx, member, AUDIT.triageDeclined, {
      type: 'triage',
      id: triage.id,
      label: triage.name,
      changes: { duplicateOfId: [null, task.id] },
    });
    await liveSignal(tx, member.orgId, 'triages', `task.${task.id}`);

    return triage;
  });

const snooze = writes(PERMISSIONS.triageUpdate)
  .route({
    summary:
      'Snooze a triage request until a time: it leaves the inbox and comes back then; null wakes it now',
  })
  .input(z.object({ id: Id, until: DateInput.nullable() }))
  .output(Triage)
  .handler(async ({ input, context: { tx, member } }) => {
    await openTriage(tx, input.id);

    if (input.until && input.until.getTime() <= Date.now()) {
      throw refused('Snooze until a time still to come');
    }

    const [triage] = await tx
      .update(triages)
      .set({ snoozedUntil: input.until })
      .where(eq(triages.id, input.id))
      .returning();

    if (!triage) throw notFound('triage request');

    await liveSignal(tx, member.orgId, 'triages');

    return triage;
  });

export const triageReviewProcedures = { markDuplicate, snooze };
