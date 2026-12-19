import { compileFilter, FilterParam } from '@erxes/plugin-sdk/filter';
import { and, eq, getTableColumns, gt, ilike, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AUDIT, PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal, recordAudit } from '#/db/core-functions.ts';
import { STATUS_TYPES, triages } from '#/db/schema.ts';
import { notFound, refused, reads, writes } from '#/orpc.ts';
import {
  afterCursor,
  contains,
  countOf,
  CountedPage,
  decodeCursor,
  Id,
  IdList,
  orderOf,
  PageInput,
  pageOf,
  Priority,
  changesOf,
} from '#/modules/shared.ts';
import { firstStatusOf, getStatus } from '#/modules/statuses/statuses.ts';
import { Task } from '#/modules/tasks/schemas.ts';
import { publishAccepted } from '#/modules/tasks/events.ts';
import { createTask } from '#/modules/tasks/service.ts';
import { checkTags } from '#/modules/tags/tags.ts';
import { restoreLinks, takeTriageLinks } from '#/modules/github/store.ts';
import { publishDeclined, publishTriageChanges } from './events.ts';
import { Triage } from './schemas.ts';
import { createTriage } from './service.ts';
import { TRIAGE_FILTER_FIELDS } from './triageFilter.ts';

const { orgId, ...columns } = getTableColumns(triages);

const getTriage = async (tx: Tx, id: string) => {
  const [triage] = await tx.select().from(triages).where(eq(triages.id, id));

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
  .route({
    summary:
      'List triage requests newest first, a page at a time with a total count; filter by team, search, creator, customer, company; snoozed ones only with snoozed',
  })
  .input(
    PageInput.extend({
      teamId: Id.optional(),
      search: z.string().trim().max(200).optional(),
      createdBy: Id.optional(),
      customerId: Id.optional(),
      companyId: Id.optional(),
      includeDeclined: z.boolean().default(false),
      /** Only the snoozed requests; without it, those still asleep are left out. */
      snoozed: z.boolean().default(false),
      /** The bar's rules: erxes-ui's `useListFilterParams().filter`. */
      filter: FilterParam.optional(),
    }),
  )
  .output(CountedPage(Triage))
  .handler(async ({ input, context: { tx, member } }) => {
    const where = and(
      input.teamId ? eq(triages.teamId, input.teamId) : undefined,
      input.search ? ilike(triages.name, contains(input.search)) : undefined,
      input.createdBy ? eq(triages.createdBy, input.createdBy) : undefined,
      input.customerId ? eq(triages.customerId, input.customerId) : undefined,
      input.companyId ? eq(triages.companyId, input.companyId) : undefined,
      input.includeDeclined ? undefined : ne(triages.status, STATUS_TYPES.cancelled),
      input.snoozed
        ? gt(triages.snoozedUntil, sql`now()`)
        : or(isNull(triages.snoozedUntil), lte(triages.snoozedUntil, sql`now()`)),
      compileFilter(TRIAGE_FILTER_FIELDS, input.filter, { me: member.userId }),
    );

    const rows = await tx
      .select(columns)
      .from(triages)
      .where(and(where, afterCursor(KEYS, decodeCursor(input.cursor))))
      .orderBy(...orderOf(KEYS))
      .limit(input.limit + 1);

    return {
      ...pageOf(rows, input.limit, (row) => [row.createdAt.toISOString(), row.id]),
      ...(await countOf(tx, triages, where)),
    };
  });

const get = reads(PERMISSIONS.triageView)
  .route({ summary: 'Get one triage request by id' })
  .input(z.object({ id: Id }))
  .output(Triage)
  .handler(({ input, context: { tx } }) => getTriage(tx, input.id));

/** Only teams taking triage; the team's other members are notified. */
const create = writes(PERMISSIONS.triageCreate)
  .route({
    summary:
      "Send a numbered triage request to a team that takes triage; notifies the team's other members",
  })
  .input(Fields.partial().required({ name: true }).extend({ teamId: Id }))
  .output(Triage)
  .handler(({ input, context: { tx, member } }) => createTriage(tx, member, input));

const update = writes(PERMISSIONS.triageUpdate)
  .route({
    summary: "Change a triage request's name, description, priority, tags, customer or company",
  })
  .input(Fields.partial().extend({ id: Id }))
  .output(Triage)
  .handler(async ({ input: { id, ...fields }, context: { tx, member } }) => {
    const before = await getTriage(tx, id);

    await checkTags(tx, fields.tagIds);

    const [triage] = await tx
      .update(triages)
      .set(changesOf(fields))
      .where(eq(triages.id, id))
      .returning();

    if (!triage) throw notFound('triage request');

    await publishTriageChanges(tx, member, triage, before);
    await liveSignal(tx, member.orgId, 'triages');

    return triage;
  });

/** Kept with its reason; "Show declined" lists it. */
const decline = writes(PERMISSIONS.triageUpdate)
  .route({
    summary:
      'Decline a triage request with a reason; it is kept, not deleted, and the decline is audited',
  })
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
      .returning();

    if (!triage) throw refused('The request is declined already');

    await publishDeclined(tx, member, triage);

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
  .route({
    summary:
      "Accept a triage request: it becomes a task with the same id in statusId or the team's first status of statusType, optionally assigned and in a project or cycle",
  })
  .input(
    z.object({
      id: Id,
      statusId: Id.optional(),
      statusType: z.number().int().min(1).max(5).optional(),
      reason: z.string().trim().max(200_000).optional(),
      /** Who takes it, and where it goes: set as it becomes a task. */
      assigneeId: Id.nullable().optional(),
      projectId: Id.nullable().optional(),
      cycleId: Id.nullable().optional(),
    }),
  )
  .output(Task)
  .handler(async ({ input, context: { tx, member } }) => {
    const triage = await getTriage(tx, input.id);
    const status = await startStatus(tx, triage.teamId, input);

    // Its GitHub issue moves to the task, which keeps the request's id.
    const links = await takeTriageLinks(tx, triage.id);

    // Whoever deletes it accepts it: an accept beside this one waits, then finds it gone.
    const [taken] = await tx
      .delete(triages)
      .where(eq(triages.id, triage.id))
      .returning({ id: triages.id });

    if (!taken) throw notFound('triage request');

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
        assigneeId: input.assigneeId ?? null,
        projectId: input.projectId ?? null,
        cycleId: input.cycleId ?? null,
      },
      { id: triage.id, createdBy: triage.createdBy, fromTriage: true },
    );

    await restoreLinks(tx, task.id, links);

    await publishAccepted(tx, member, task, input.reason);

    await liveSignal(tx, member.orgId, 'triages');

    return task;
  });

export const triageProcedures = { list, get, create, update, decline, accept };
