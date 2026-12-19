import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import type { Tx } from '#/db/client.ts';
import { withOrg } from '#/db/client.ts';
import { liveSignal, publishEvents } from '#/db/core-functions.ts';
import { STATUS_TYPES, tasks, teams } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { writes } from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';
import { aboutTask } from './events.ts';
import { withDescendants } from './family.ts';
import type { Actor } from './service.ts';

// An archived task leaves lists and boards (`taskConditions`) but keeps everything: its
// timeline, relations and place in reports. Restoring puts it back. A task's sub-tasks go and
// come back with it.

type Task = typeof tasks.$inferSelect;

/** Sets or clears `archivedAt` on the tasks and their sub-tasks; returns the ones it changed. */
const setArchived = async (tx: Tx, actor: Actor, ids: string[], archived: boolean) => {
  const family = await withDescendants(tx, ids);

  const changed = await tx
    .update(tasks)
    .set({ archivedAt: archived ? new Date() : null })
    .where(
      and(
        inArray(tasks.id, family),
        archived ? isNull(tasks.archivedAt) : isNotNull(tasks.archivedAt),
      ),
    )
    .returning();

  await publishArchived(tx, actor, changed, archived);

  return changed.map((task) => task.id);
};

const publishArchived = async (tx: Tx, actor: Actor, changed: Task[], archived: boolean) => {
  if (changed.length === 0) return;

  await publishEvents(
    tx,
    changed.map((task) =>
      aboutTask(actor, task, {
        type: archived ? EVENTS.taskArchived : EVENTS.taskRestored,
        summary: archived ? `Archived ${task.name}` : `Restored ${task.name} from the archive`,
      }),
    ),
  );
  await liveSignal(tx, actor.orgId, 'tasks', ...changed.map((task) => `task.${task.id}`));
};

const Ids = z.object({ ids: z.array(Id).min(1).max(100) });

const archive = writes(PERMISSIONS.taskUpdate)
  .route({
    summary:
      'Archive up to 100 tasks with their sub-tasks: they leave lists until restored; returns the archived ids',
  })
  .input(Ids)
  .output(z.object({ ids: z.array(z.string()) }))
  .handler(async ({ input, context: { tx, member } }) => ({
    ids: await setArchived(tx, member, input.ids, true),
  }));

const restore = writes(PERMISSIONS.taskUpdate)
  .route({
    summary: 'Restore up to 100 archived tasks with their sub-tasks; returns the restored ids',
  })
  .input(Ids)
  .output(z.object({ ids: z.array(z.string()) }))
  .handler(async ({ input, context: { tx, member } }) => ({
    ids: await setArchived(tx, member, input.ids, false),
  }));

export const archiveProcedures = { archive, restore };

/**
 * Archives one organisation's done and cancelled tasks that closed longer ago than their team's
 * `autoArchiveMonths`. Safe to repeat: archived tasks are skipped. The job, not a member, does it.
 */
export const autoArchive = async (orgId: string, now = new Date()) => {
  const archived = await withOrg(orgId, async (tx) => {
    const due = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .innerJoin(teams, eq(teams.id, tasks.teamId))
      .where(
        and(
          isNull(tasks.archivedAt),
          sql`${teams.autoArchiveMonths} > 0`,
          sql`${tasks.statusType} in (${STATUS_TYPES.completed}, ${STATUS_TYPES.cancelled})`,
          sql`coalesce(${tasks.statusChangedAt}, ${tasks.updatedAt}) < ${now.toISOString()}::timestamptz - make_interval(months => ${teams.autoArchiveMonths})`,
        ),
      );

    if (due.length === 0) return [];

    const changed = await tx
      .update(tasks)
      .set({ archivedAt: now })
      .where(
        inArray(
          tasks.id,
          due.map((row) => row.id),
        ),
      )
      .returning();

    await publishArchived(tx, { orgId }, changed, true);

    return changed;
  });

  if (archived.length > 0) logger.info({ orgId, archived: archived.length }, 'tasks archived');
};
