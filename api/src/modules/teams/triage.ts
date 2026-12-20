import { and, eq } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { statuses, STATUS_TYPES, tasks } from '#/db/schema.ts';
import { refused } from '#/orpc.ts';
import { firstStatusOf } from '#/modules/statuses/statuses.ts';
import { updateTasks } from '#/modules/tasks/bulk.ts';
import type { Actor } from '#/modules/tasks/service.ts';

// A team taking triage has one Triage status, where requests wait: it comes with triage and goes
// with it, as in Linear.

/** The Triage status, made once; `name` in the member's language. */
export const openTriage = async (tx: Tx, orgId: string, teamId: string, name = 'Triage') => {
  if (await firstStatusOf(tx, teamId, STATUS_TYPES.triage)) return;

  await tx
    .insert(statuses)
    .values({ orgId, teamId, name, color: '#F97316', type: STATUS_TYPES.triage, order: 0 });
};

/** Requests still waiting move to the team's backlog, then the Triage status goes. */
export const closeTriage = async (tx: Tx, actor: Actor, teamId: string) => {
  const triage = await firstStatusOf(tx, teamId, STATUS_TYPES.triage);

  if (!triage) return;

  const waiting = await tx
    .select({ id: tasks.id })
    .from(tasks)
    .where(eq(tasks.statusId, triage.id));

  if (waiting.length > 0) {
    const backlog = await firstStatusOf(tx, teamId, STATUS_TYPES.backlog);

    if (!backlog) throw refused('The team needs a backlog status for its waiting requests');

    await updateTasks(
      tx,
      actor,
      waiting.map((task) => task.id),
      { statusId: backlog.id },
    );
  }

  await tx.delete(statuses).where(and(eq(statuses.id, triage.id), eq(statuses.teamId, teamId)));
};
