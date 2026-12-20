import { and, asc, eq, getTableColumns, inArray, max, ne, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { AUDIT, PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal, recordAudit } from '#/db/core-functions.ts';
import { statuses, STATUS_TYPES, tasks, templates } from '#/db/schema.ts';
import { found, conflict, notFound, reads, refused, writes } from '#/orpc.ts';
import { getTeam } from '#/modules/teams/service.ts';
import { Id, Removed, changesOf } from '#/modules/shared.ts';

/** The types members give statuses; triage's own status comes with triage (`teams/triage.ts`). */
const StatusType = z.number().int().min(1).max(5);

/** Any status's type, triage too. */
const AnyStatusType = z.number().int().min(1).max(6);

const Color = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const { orgId, ...columns } = getTableColumns(statuses);

const Status = createSelectSchema(statuses).omit({ orgId: true });

/** Triage's status keeps its type and goes only with triage. */
const notTriage = (status: { type: number }, what: string) => {
  if (status.type === STATUS_TYPES.triage) {
    throw refused(`The Triage status ${what}: turn triage off in the team's settings instead`);
  }
};

export const getStatus = async (tx: Tx, id: string) => {
  const [status] = await tx.select(columns).from(statuses).where(eq(statuses.id, id));

  if (!status) throw notFound('status');

  return status;
};

/** The team's first status of a type: where new tasks land. */
export const firstStatusOf = async (tx: Tx, teamId: string, type: number) => {
  const [status] = await tx
    .select(columns)
    .from(statuses)
    .where(and(eq(statuses.teamId, teamId), eq(statuses.type, type)))
    .orderBy(asc(statuses.order), asc(statuses.createdAt))
    .limit(1);

  return status;
};

/**
 * Refuses taking the team's last status of a type away: new tasks need a to-do status, accepted
 * requests a backlog one, and a task moving teams one of its own type.
 */
const keepOneOfType = async (tx: Tx, status: { id: string; teamId: string; type: number }) => {
  const [other] = await tx
    .select({ id: statuses.id })
    .from(statuses)
    .where(
      and(
        eq(statuses.teamId, status.teamId),
        eq(statuses.type, status.type),
        ne(statuses.id, status.id),
      ),
    )
    .limit(1)
    .for('update');

  if (!other) throw conflict('The team keeps at least one status of each type');
};

/** A team's statuses by type (started, unstarted, backlog, completed, cancelled, triage), then order. */
const list = reads(PERMISSIONS.statusView)
  .route({
    summary:
      "List a team's task statuses by type (1 started, 2 unstarted, 3 backlog, 4 completed, 5 cancelled, 6 triage), then order",
  })
  .input(z.object({ teamId: Id, type: AnyStatusType.optional() }))
  .output(z.array(Status))
  .handler(async ({ input, context: { tx } }) =>
    tx
      .select(columns)
      .from(statuses)
      .where(
        and(
          eq(statuses.teamId, input.teamId),
          input.type ? eq(statuses.type, input.type) : undefined,
        ),
      )
      .orderBy(asc(statuses.type), asc(statuses.order), asc(statuses.createdAt)),
  );

/** Added after the type's last status. */
const create = writes(PERMISSIONS.statusManage)
  .route({
    summary: 'Add a status to a team, with a #rrggbb color, after the last status of its type',
  })
  .input(
    z.object({
      teamId: Id,
      name: z.string().trim().min(1).max(100),
      description: z.string().trim().max(1000).optional(),
      color: Color,
      type: StatusType,
    }),
  )
  .output(Status)
  .handler(async ({ input, context: { tx, member } }) => {
    await getTeam(tx, input.teamId);

    const [last] = await tx
      .select({ order: max(statuses.order) })
      .from(statuses)
      .where(and(eq(statuses.teamId, input.teamId), eq(statuses.type, input.type)));

    const [status] = await tx
      .insert(statuses)
      .values({ ...input, orgId: member.orgId, order: (last?.order ?? -1) + 1 })
      .returning(columns);

    await liveSignal(tx, member.orgId, `statuses.${input.teamId}`);

    return found(status, 'status');
  });

/** A changed type moves the status's tasks with it, so progress stays right. */
const update = writes(PERMISSIONS.statusManage)
  .route({
    summary:
      "Change a status's name, description, color, type or order; a new type moves its tasks to that type too",
  })
  .input(
    z.object({
      id: Id,
      name: z.string().trim().min(1).max(100).optional(),
      description: z.string().trim().max(1000).optional(),
      color: Color.optional(),
      type: StatusType.optional(),
      order: z.number().int().min(0).max(10_000).optional(),
    }),
  )
  .output(Status)
  .handler(async ({ input: { id, ...fields }, context: { tx, member } }) => {
    const before = await getStatus(tx, id);

    if (fields.type && fields.type !== before.type) {
      notTriage(before, 'keeps its type');
      await keepOneOfType(tx, before);
    }

    const [status] = await tx
      .update(statuses)
      .set(changesOf(fields))
      .where(eq(statuses.id, id))
      .returning(columns);

    if (fields.type && fields.type !== before.type) {
      await tx
        .update(tasks)
        .set({ statusType: fields.type, statusChangedAt: new Date() })
        .where(eq(tasks.statusId, id));
    }

    await liveSignal(tx, member.orgId, `statuses.${before.teamId}`, 'tasks');

    return status ?? before;
  });

/** `ids`, every status of one type in the team, in their new order. */
const reorder = writes(PERMISSIONS.statusManage)
  .route({
    summary:
      "Reorder a team's statuses of one type; ids must list every status of that type exactly once",
  })
  .input(z.object({ teamId: Id, type: StatusType, ids: z.array(Id).min(1).max(100) }))
  .output(z.array(Status))
  .handler(async ({ input, context: { tx, member } }) => {
    const ofType = and(eq(statuses.teamId, input.teamId), eq(statuses.type, input.type));

    // Locked, so no status leaves the type or goes away before the update.
    const current = await tx.select({ id: statuses.id }).from(statuses).where(ofType).for('update');
    const known = new Set(current.map((row) => row.id));

    // Each status exactly once: no duplicates, none missing, none from elsewhere.
    const exact =
      input.ids.length === known.size &&
      new Set(input.ids).size === input.ids.length &&
      input.ids.every((id) => known.has(id));

    if (!exact) throw conflict('The statuses changed: reload and try again');

    const order = sql.join(
      input.ids.map((id, index) => sql`when ${id} then ${index}::int`),
      sql` `,
    );

    const rows = await tx
      .update(statuses)
      .set({ order: sql`case ${statuses.id} ${order} end` })
      .where(and(ofType, inArray(statuses.id, input.ids)))
      .returning(columns);

    if (rows.length !== input.ids.length) {
      throw conflict('The statuses changed: reload and try again');
    }

    await liveSignal(tx, member.orgId, `statuses.${input.teamId}`);

    return rows.toSorted((a, b) => a.order - b.order);
  });

/** Only a status no task uses. */
const remove = writes(PERMISSIONS.statusManage)
  .route({
    summary:
      'Delete a status for good if no task uses it and its type keeps another; clears it from templates and audits it',
  })
  .input(z.object({ id: Id }))
  .output(Removed)
  .handler(async ({ input, context: { tx, member } }) => {
    const status = await getStatus(tx, input.id);

    notTriage(status, "can't be deleted");

    const [used] = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.statusId, input.id))
      .limit(1);

    if (used) throw conflict('Tasks use this status: move them first');

    await keepOneOfType(tx, status);

    await tx.delete(statuses).where(eq(statuses.id, input.id));
    // Templates name statuses in their defaults; a deleted one would fail every task made from them.
    await tx
      .update(templates)
      .set({ defaults: sql`${templates.defaults} - 'statusId'` })
      .where(
        and(
          eq(templates.teamId, status.teamId),
          sql`${templates.defaults}->>'statusId' = ${input.id}`,
        ),
      );
    await recordAudit(tx, member, AUDIT.statusRemoved, {
      type: 'status',
      id: status.id,
      label: status.name,
    });
    await liveSignal(tx, member.orgId, `statuses.${status.teamId}`);

    return { id: input.id };
  });

export const statusProcedures = { list, create, update, reorder, remove };
