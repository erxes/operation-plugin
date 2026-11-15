import { and, eq, getTableColumns, ilike, max, ne } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { AUDIT, EVENTS, PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal, publishEvent, recordAudit, subjectOf } from '#/db/core-functions.ts';
import { STATUS_TYPES, teams, triages } from '#/db/schema.ts';
import { createNote } from '#/modules/notes/notes.ts';
import { found, notFound, refused, reads, writes } from '#/orpc.ts';
import { recordActivity } from '#/modules/activities/activities.ts';
import {
  afterCursor,
  contains,
  decodeCursor,
  Id,
  IdList,
  orderOf,
  Page,
  PageInput,
  pageOf,
  Priority,
} from '#/modules/shared.ts';
import { firstStatusOf, getStatus } from '#/modules/statuses/statuses.ts';
import { Task } from '#/modules/tasks/schemas.ts';
import { createTask } from '#/modules/tasks/service.ts';
import { getTeam, teamMemberIds } from '#/modules/teams/teams.ts';

const { orgId, ...columns } = getTableColumns(triages);

const Triage = createSelectSchema(triages).omit({ orgId: true });

const getTriage = async (tx: Tx, id: string) => {
  const [triage] = await tx.select(columns).from(triages).where(eq(triages.id, id));

  if (!triage) throw notFound('triage request');

  return triage;
};

const Fields = z.object({
  name: z.string().trim().min(1).max(500),
  description: z.string().max(200_000).nullable(),
  priority: Priority,
  tagIds: IdList,
  customerId: Id.nullable(),
  companyId: Id.nullable(),
});

const KEYS = [
  { column: triages.createdAt, desc: true, cast: 'timestamptz' as const },
  { column: triages.id, desc: true },
];

/** Newest first; declined requests only with `includeDeclined`. */
const list = reads(PERMISSIONS.triageView)
  .input(
    PageInput.extend({
      teamId: Id.optional(),
      search: z.string().trim().max(200).optional(),
      createdBy: Id.optional(),
      customerId: Id.optional(),
      companyId: Id.optional(),
      includeDeclined: z.boolean().default(false),
    }),
  )
  .output(Page(Triage))
  .handler(async ({ input, context: { tx } }) => {
    const rows = await tx
      .select(columns)
      .from(triages)
      .where(
        and(
          input.teamId ? eq(triages.teamId, input.teamId) : undefined,
          input.search ? ilike(triages.name, contains(input.search)) : undefined,
          input.createdBy ? eq(triages.createdBy, input.createdBy) : undefined,
          input.customerId ? eq(triages.customerId, input.customerId) : undefined,
          input.companyId ? eq(triages.companyId, input.companyId) : undefined,
          input.includeDeclined ? undefined : ne(triages.status, STATUS_TYPES.cancelled),
          afterCursor(KEYS, decodeCursor(input.cursor)),
        ),
      )
      .orderBy(...orderOf(KEYS))
      .limit(input.limit + 1);

    return pageOf(rows, input.limit, (row) => [row.createdAt.toISOString(), row.id]);
  });

const get = reads(PERMISSIONS.triageView)
  .input(z.object({ id: Id }))
  .output(Triage)
  .handler(({ input, context: { tx } }) => getTriage(tx, input.id));

/** Only teams taking triage; the team's other members are notified. */
const create = writes(PERMISSIONS.triageCreate)
  .input(Fields.partial().required({ name: true }).extend({ teamId: Id }))
  .output(Triage)
  .handler(async ({ input, context: { tx, member } }) => {
    const team = await getTeam(tx, input.teamId);

    if (!team.triageEnabled) throw refused("The team doesn't take triage requests");

    await tx.select({ id: teams.id }).from(teams).where(eq(teams.id, team.id)).for('update');

    const [last] = await tx
      .select({ number: max(triages.number) })
      .from(triages)
      .where(eq(triages.teamId, team.id));

    const [triage] = await tx
      .insert(triages)
      .values({
        ...input,
        orgId: member.orgId,
        number: (last?.number ?? 0) + 1,
        createdBy: member.userId,
      })
      .returning();

    if (!triage) throw notFound('triage request');

    const userIds = (await teamMemberIds(tx, team.id)).filter((id) => id !== member.userId);
    const link = `/operation/team/${team.id}/triage/${triage.id}`;

    await publishEvent(tx, {
      orgId: member.orgId,
      type: EVENTS.triageCreated,
      payload: { triage },
      subject: subjectOf(triage),
      summary: `Triage request ${triage.name} sent to ${team.name}`,
      actorUserId: member.userId,
      entity: { type: 'operation.triage', id: triage.id },
      link,
      dedupeKey: `triage:${triage.id}:created`,
      notify: userIds.length
        ? { userIds, title: `New triage request in ${team.name}: ${triage.name}`, link }
        : undefined,
    });
    await liveSignal(tx, member.orgId, 'triages');

    return triage;
  });

const update = writes(PERMISSIONS.triageUpdate)
  .input(Fields.partial().extend({ id: Id }))
  .output(Triage)
  .handler(async ({ input: { id, ...fields }, context: { tx, member } }) => {
    await getTriage(tx, id);

    const [triage] = await tx
      .update(triages)
      .set(fields)
      .where(eq(triages.id, id))
      .returning(columns);

    await liveSignal(tx, member.orgId, 'triages');

    return found(triage, 'triage request');
  });

/** Kept with its reason; "Show declined" lists it. */
const decline = writes(PERMISSIONS.triageUpdate)
  .input(z.object({ id: Id, reason: z.string().trim().min(1).max(2000) }))
  .output(Triage)
  .handler(async ({ input, context: { tx, member } }) => {
    await getTriage(tx, input.id);

    // Only a request not declined yet changes, so of two declines at once the
    // second is refused and the first reason stays.
    const [triage] = await tx
      .update(triages)
      .set({ status: STATUS_TYPES.cancelled, declineReason: input.reason })
      .where(and(eq(triages.id, input.id), ne(triages.status, STATUS_TYPES.cancelled)))
      .returning(columns);

    if (!triage) throw refused('The request is declined already');

    await recordAudit(tx, member, AUDIT.triageDeclined, {
      type: 'triage',
      id: triage.id,
      label: triage.name,
      changes: { declineReason: [null, input.reason] },
    });
    await liveSignal(tx, member.orgId, 'triages');

    return triage;
  });

/** `statusId`, one of the team's statuses, or the team's first of `statusType`. */
const startStatus = async (
  tx: Tx,
  teamId: string,
  input: { statusId?: string; statusType?: number },
) => {
  if (input.statusId) {
    const status = await getStatus(tx, input.statusId);

    if (status.teamId !== teamId) throw refused("The status isn't one of the team's");

    return status;
  }

  if (!input.statusType) return undefined;

  const status = await firstStatusOf(tx, teamId, input.statusType);

  if (!status) throw refused('The team has no status of that type');

  return status;
};

/**
 * The request becomes a task with the same id, number aside, in `statusId`
 * or the team's first status of `statusType` (its backlog by default).
 * `reason` is kept as the task's first note.
 */
const accept = writes(PERMISSIONS.triageConvert)
  .input(
    z.object({
      id: Id,
      statusId: Id.optional(),
      statusType: z.number().int().min(1).max(5).optional(),
      reason: z.string().trim().max(200_000).optional(),
    }),
  )
  .output(Task)
  .handler(async ({ input, context: { tx, member } }) => {
    const triage = await getTriage(tx, input.id);
    const status = await startStatus(tx, triage.teamId, input);

    await tx.delete(triages).where(eq(triages.id, triage.id));

    const task = await createTask(
      tx,
      member,
      {
        teamId: triage.teamId,
        name: triage.name,
        description: triage.description,
        priority: triage.priority,
        tagIds: triage.tagIds,
        customerId: triage.customerId,
        companyId: triage.companyId,
        statusId: status?.id,
      },
      { id: triage.id, createdBy: triage.createdBy, fromTriage: true },
    );

    if (input.reason) {
      await createNote(tx, member, {
        contentType: 'task',
        contentId: task.id,
        content: input.reason,
      });
    }

    if (status?.type !== STATUS_TYPES.cancelled) {
      await recordActivity(tx, {
        orgId: member.orgId,
        contentId: task.id,
        module: 'TRIAGE_ACCEPTANCE',
        action: 'ACCEPTED',
        newValue: task.id,
        previousValue: triage.id,
        createdBy: member.userId,
      });
    }

    await liveSignal(tx, member.orgId, 'triages');

    return task;
  });

export const triageProcedures = { list, get, create, update, decline, accept };
