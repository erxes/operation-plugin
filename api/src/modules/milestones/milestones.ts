import { and, desc, eq, ilike, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { milestones, STATUS_TYPES, tasks } from '#/db/schema.ts';
import { found, notFound, reads, writes } from '#/orpc.ts';
import { recordActivity } from '#/modules/activities/activities.ts';
import { getProject } from '#/modules/projects/projects.ts';
import {
  afterCursor,
  contains,
  DateInput,
  decodeCursor,
  Id,
  orderOf,
  PageInput,
  pageOf,
} from '#/modules/shared.ts';

const getMilestone = async (tx: Tx, orgId: string, id: string) => {
  const [milestone] = await tx
    .select()
    .from(milestones)
    .where(and(eq(milestones.id, id), eq(milestones.orgId, orgId)));

  if (!milestone) throw notFound('milestone');

  return milestone;
};

const Fields = z.object({
  name: z.string().trim().min(1).max(500),
  description: z.string().max(200_000).nullable(),
  targetDate: DateInput.nullable(),
});

const KEYS = [
  { column: milestones.createdAt, desc: true, cast: 'timestamptz' as const },
  { column: milestones.id, desc: true },
];

/** A project's milestones, newest first. */
const list = reads()
  .input(PageInput.extend({ projectId: Id, search: z.string().trim().max(200).optional() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const rows = await tx
      .select()
      .from(milestones)
      .where(
        and(
          eq(milestones.orgId, member.orgId),
          eq(milestones.projectId, input.projectId),
          input.search ? ilike(milestones.name, contains(input.search)) : undefined,
          afterCursor(KEYS, decodeCursor(input.cursor)),
        ),
      )
      .orderBy(...orderOf(KEYS))
      .limit(input.limit + 1);

    return pageOf(rows, input.limit, (row) => [row.createdAt.toISOString(), row.id]);
  });

const get = reads()
  .input(z.object({ id: Id }))
  .handler(({ input, context: { tx, member } }) => getMilestone(tx, member.orgId, input.id));

const create = writes(PERMISSIONS.milestoneManage)
  .input(Fields.partial().required({ name: true }).extend({ projectId: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    await getProject(tx, member.orgId, input.projectId);
    const [milestone] = await tx
      .insert(milestones)
      .values({ ...input, orgId: member.orgId, createdBy: member.userId })
      .returning();

    if (!milestone) throw notFound('milestone');

    await recordActivity(tx, {
      orgId: member.orgId,
      contentId: input.projectId,
      module: 'MILESTONE',
      action: 'CREATED',
      newValue: milestone.id,
      createdBy: member.userId,
    });
    await liveSignal(tx, member.orgId, `milestones.${input.projectId}`);

    return milestone;
  });

const update = writes(PERMISSIONS.milestoneManage)
  .input(Fields.partial().extend({ id: Id }))
  .handler(async ({ input: { id, ...fields }, context: { tx, member } }) => {
    const before = await getMilestone(tx, member.orgId, id);
    const [milestone] = await tx
      .update(milestones)
      .set(fields)
      .where(eq(milestones.id, id))
      .returning();

    await liveSignal(tx, member.orgId, `milestones.${before.projectId}`);

    return found(milestone, 'milestone');
  });

/** Its tasks stay in the project without a milestone. */
const remove = writes(PERMISSIONS.milestoneManage)
  .input(z.object({ id: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    const milestone = await getMilestone(tx, member.orgId, input.id);

    await tx.delete(milestones).where(eq(milestones.id, input.id));
    await recordActivity(tx, {
      orgId: member.orgId,
      contentId: milestone.projectId,
      module: 'MILESTONE',
      action: 'REMOVED',
      previousValue: milestone.id,
      createdBy: member.userId,
    });
    await liveSignal(tx, member.orgId, `milestones.${milestone.projectId}`, 'tasks');

    return { id: input.id };
  });

const scope = sql`coalesce(nullif(${tasks.estimatePoint}, 0), 1)`;

/** Each milestone of a project with its scope, started and completed. */
const progress = reads()
  .input(z.object({ projectId: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    await getProject(tx, member.orgId, input.projectId);

    return tx
      .select({
        id: milestones.id,
        name: milestones.name,
        targetDate: milestones.targetDate,
        totalScope: sql<number>`coalesce(sum(${scope}) filter (where ${tasks.statusType} <> ${STATUS_TYPES.cancelled}), 0)::int`,
        totalStartedScope: sql<number>`coalesce(sum(${scope}) filter (where ${tasks.statusType} = ${STATUS_TYPES.started}), 0)::int`,
        totalCompletedScope: sql<number>`coalesce(sum(${scope}) filter (where ${tasks.statusType} = ${STATUS_TYPES.completed}), 0)::int`,
      })
      .from(milestones)
      .leftJoin(tasks, eq(tasks.milestoneId, milestones.id))
      .where(and(eq(milestones.orgId, member.orgId), eq(milestones.projectId, input.projectId)))
      .groupBy(milestones.id)
      .orderBy(desc(milestones.createdAt));
  });

export const milestoneProcedures = { list, get, create, update, remove, progress };
