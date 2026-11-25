import { and, desc, eq, getTableColumns, ilike, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { AUDIT, PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { Progress } from '#/db/columns.ts';
import { liveSignal, recordAudit } from '#/db/core-functions.ts';
import { milestones, STATUS_TYPES, tasks } from '#/db/schema.ts';
import { found, notFound, reads, writes } from '#/orpc.ts';
import { publishMilestone } from '#/modules/projects/events.ts';
import { getProject } from '#/modules/projects/projects.ts';
import {
  afterCursor,
  contains,
  DateInput,
  decodeCursor,
  Id,
  orderOf,
  Page,
  PageInput,
  pageOf,
  Removed,
  changesOf,
} from '#/modules/shared.ts';

const { orgId, ...columns } = getTableColumns(milestones);

const Milestone = createSelectSchema(milestones).omit({ orgId: true });

const getMilestone = async (tx: Tx, id: string) => {
  const [milestone] = await tx.select(columns).from(milestones).where(eq(milestones.id, id));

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
const list = reads(PERMISSIONS.milestoneView)
  .route({
    summary:
      "List a project's milestones, newest first, with optional name search, up to 100 a page",
  })
  .input(PageInput.extend({ projectId: Id, search: z.string().trim().max(200).optional() }))
  .output(Page(Milestone))
  .handler(async ({ input, context: { tx } }) => {
    const rows = await tx
      .select(columns)
      .from(milestones)
      .where(
        and(
          eq(milestones.projectId, input.projectId),
          input.search ? ilike(milestones.name, contains(input.search)) : undefined,
          afterCursor(KEYS, decodeCursor(input.cursor)),
        ),
      )
      .orderBy(...orderOf(KEYS))
      .limit(input.limit + 1);

    return pageOf(rows, input.limit, (row) => [row.createdAt.toISOString(), row.id]);
  });

const get = reads(PERMISSIONS.milestoneView)
  .route({ summary: 'Get one milestone by id' })
  .input(z.object({ id: Id }))
  .output(Milestone)
  .handler(({ input, context: { tx } }) => getMilestone(tx, input.id));

const create = writes(PERMISSIONS.milestoneManage)
  .route({ summary: "Add a milestone to a project and post it on the project's timeline" })
  .input(Fields.partial().required({ name: true }).extend({ projectId: Id }))
  .output(Milestone)
  .handler(async ({ input, context: { tx, member } }) => {
    const project = await getProject(tx, input.projectId);

    const [milestone] = await tx
      .insert(milestones)
      .values({ ...input, orgId: member.orgId, createdBy: member.userId })
      .returning(columns);

    if (!milestone) throw notFound('milestone');

    await publishMilestone(tx, member, project, milestone, 'added');
    await liveSignal(tx, member.orgId, `milestones.${input.projectId}`);

    return milestone;
  });

const update = writes(PERMISSIONS.milestoneManage)
  .route({ summary: "Change a milestone's name, description or target date" })
  .input(Fields.partial().extend({ id: Id }))
  .output(Milestone)
  .handler(async ({ input: { id, ...fields }, context: { tx, member } }) => {
    const before = await getMilestone(tx, id);

    const [milestone] = await tx
      .update(milestones)
      .set(changesOf(fields))
      .where(eq(milestones.id, id))
      .returning(columns);

    await liveSignal(tx, member.orgId, `milestones.${before.projectId}`);

    return found(milestone, 'milestone');
  });

/** Its tasks stay in the project without a milestone. */
const remove = writes(PERMISSIONS.milestoneManage)
  .route({
    summary:
      'Delete a milestone for good and record it in the audit log; its tasks stay in the project without one',
  })
  .input(z.object({ id: Id }))
  .output(Removed)
  .handler(async ({ input, context: { tx, member } }) => {
    const milestone = await getMilestone(tx, input.id);

    await tx.update(tasks).set({ milestoneId: null }).where(eq(tasks.milestoneId, milestone.id));
    await tx.delete(milestones).where(eq(milestones.id, milestone.id));
    await recordAudit(tx, member, AUDIT.milestoneRemoved, {
      type: 'milestone',
      id: milestone.id,
      label: milestone.name,
    });
    await publishMilestone(
      tx,
      member,
      await getProject(tx, milestone.projectId),
      milestone,
      'removed',
    );
    await liveSignal(tx, member.orgId, `milestones.${milestone.projectId}`, 'tasks');

    return { id: input.id };
  });

const scope = sql`coalesce(nullif(${tasks.estimatePoint}, 0), 1)`;

/** Each milestone of a project with its scope, started and completed. */
const progress = reads(PERMISSIONS.milestoneView)
  .route({
    summary:
      "Get each of a project's milestones with its total, started and completed scope, newest first",
  })
  .input(z.object({ projectId: Id }))
  .output(
    z.array(Progress.extend(Milestone.pick({ id: true, name: true, targetDate: true }).shape)),
  )
  .handler(async ({ input, context: { tx } }) => {
    await getProject(tx, input.projectId);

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
      .where(eq(milestones.projectId, input.projectId))
      .groupBy(milestones.id)
      .orderBy(desc(milestones.createdAt));
  });

export const milestoneProcedures = { list, get, create, update, remove, progress };
