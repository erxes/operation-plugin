import { and, asc, eq, getTableColumns, ilike, inArray, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { INITIATIVE_STATUSES, initiativeProjects, initiatives } from '#/db/planning.ts';
import { projects } from '#/db/schema.ts';
import { notFound, reads, writes } from '#/orpc.ts';
import { contains, DateInput, Id, Removed, UniqueIds } from '#/modules/shared.ts';
import { Rollup, rollupsOf } from './rollup.ts';

// Initiatives group projects towards one goal, a roadmap above projects. They take the projects'
// permissions: whoever may change projects may plan them.

const { orgId: _org, ...columns } = getTableColumns(initiatives);

export const Initiative = createSelectSchema(initiatives)
  .omit({ orgId: true })
  .extend(Rollup.shape);

const Fields = z.object({
  name: z.string().trim().min(1).max(500),
  description: z.string().max(200_000).nullable(),
  status: z.enum(INITIATIVE_STATUSES),
  ownerId: Id.nullable(),
  targetDate: DateInput.nullable(),
});

/** Active first, then planned, then completed; the nearest target first within each. */
const STATUS_RANK = sql`array_position(array['active', 'planned', 'completed'], ${initiatives.status})`;

const withRollups = async (tx: Tx, rows: Omit<typeof initiatives.$inferSelect, 'orgId'>[]) => {
  const rollups = await rollupsOf(
    tx,
    rows.map((row) => row.id),
  );

  return rows.flatMap((row) => {
    const rollup = rollups.get(row.id);

    return rollup ? [{ ...row, ...rollup }] : [];
  });
};

const getInitiative = async (tx: Tx, id: string) => {
  const [initiative] = await tx.select(columns).from(initiatives).where(eq(initiatives.id, id));

  if (!initiative) throw notFound('initiative');

  return initiative;
};

const checkProjects = async (tx: Tx, ids: string[]) => {
  const found = await tx
    .select({ id: projects.id })
    .from(projects)
    .where(inArray(projects.id, ids));

  if (found.length !== ids.length) throw notFound('project');
};

const list = reads(PERMISSIONS.projectView)
  .route({
    summary:
      'List initiatives with their projects’ progress and worst health, by name search, status or project',
  })
  .input(
    z.object({
      search: z.string().trim().max(200).optional(),
      status: z.enum(INITIATIVE_STATUSES).optional(),
      /** The initiatives a project is in. */
      projectId: Id.optional(),
    }),
  )
  .output(z.array(Initiative))
  .handler(async ({ input, context: { tx } }) => {
    const inProject = tx
      .select({ id: initiativeProjects.initiativeId })
      .from(initiativeProjects)
      .where(eq(initiativeProjects.projectId, input.projectId ?? ''));

    const rows = await tx
      .select(columns)
      .from(initiatives)
      .where(
        and(
          input.search ? ilike(initiatives.name, contains(input.search)) : undefined,
          input.status ? eq(initiatives.status, input.status) : undefined,
          input.projectId ? inArray(initiatives.id, inProject) : undefined,
        ),
      )
      .orderBy(
        STATUS_RANK,
        sql`${initiatives.targetDate} asc nulls last`,
        asc(initiatives.name),
        asc(initiatives.id),
      )
      .limit(500);

    return withRollups(tx, rows);
  });

const get = reads(PERMISSIONS.projectView)
  .route({ summary: 'Get one initiative with its rollup' })
  .input(z.object({ id: Id }))
  .output(Initiative)
  .handler(async ({ input, context: { tx } }) => {
    const [initiative] = await withRollups(tx, [await getInitiative(tx, input.id)]);

    if (!initiative) throw notFound('initiative');

    return initiative;
  });

const create = writes(PERMISSIONS.projectCreate)
  .route({ summary: 'Create an initiative, optionally with its first projects' })
  .input(Fields.partial().required({ name: true }).extend({ projectIds: UniqueIds.optional() }))
  .output(Initiative)
  .handler(async ({ input: { projectIds, ...fields }, context: { tx, member } }) => {
    if (projectIds) await checkProjects(tx, projectIds);

    const [initiative] = await tx
      .insert(initiatives)
      .values({ ...fields, orgId: member.orgId, createdBy: member.userId ?? null })
      .returning(columns);

    if (!initiative) throw notFound('initiative');

    if (projectIds) {
      await tx.insert(initiativeProjects).values(
        projectIds.map((projectId) => ({
          initiativeId: initiative.id,
          projectId,
          orgId: member.orgId,
        })),
      );
    }

    await liveSignal(tx, member.orgId, 'initiatives');

    const [created] = await withRollups(tx, [initiative]);

    if (!created) throw notFound('initiative');

    return created;
  });

const update = writes(PERMISSIONS.projectUpdate)
  .route({ summary: "Change an initiative's name, description, status, owner or target date" })
  .input(Fields.partial().extend({ id: Id }))
  .output(Initiative)
  .handler(async ({ input: { id, ...changes }, context: { tx, member } }) => {
    await getInitiative(tx, id);

    const [initiative] = await tx
      .update(initiatives)
      .set(changes)
      .where(eq(initiatives.id, id))
      .returning(columns);

    if (!initiative) throw notFound('initiative');

    await liveSignal(tx, member.orgId, 'initiatives', `initiative.${id}`);

    const [updated] = await withRollups(tx, [initiative]);

    if (!updated) throw notFound('initiative');

    return updated;
  });

const remove = writes(PERMISSIONS.projectRemove)
  .route({ summary: 'Delete an initiative; its projects stay' })
  .input(z.object({ id: Id }))
  .output(Removed)
  .handler(async ({ input, context: { tx, member } }) => {
    await getInitiative(tx, input.id);
    await tx.delete(initiatives).where(eq(initiatives.id, input.id));
    await liveSignal(tx, member.orgId, 'initiatives', `initiative.${input.id}`);

    return { id: input.id };
  });

const addProjects = writes(PERMISSIONS.projectUpdate)
  .route({ summary: 'Add projects to an initiative; ones already in it are kept' })
  .input(z.object({ id: Id, projectIds: UniqueIds }))
  .output(z.object({ added: z.number() }))
  .handler(async ({ input, context: { tx, member } }) => {
    await getInitiative(tx, input.id);
    await checkProjects(tx, input.projectIds);

    const added = await tx
      .insert(initiativeProjects)
      .values(
        input.projectIds.map((projectId) => ({
          initiativeId: input.id,
          projectId,
          orgId: member.orgId,
        })),
      )
      .onConflictDoNothing()
      .returning({ projectId: initiativeProjects.projectId });

    await liveSignal(tx, member.orgId, 'initiatives', `initiative.${input.id}`);

    return { added: added.length };
  });

const removeProject = writes(PERMISSIONS.projectUpdate)
  .route({ summary: 'Take a project out of an initiative; the project stays' })
  .input(z.object({ id: Id, projectId: Id }))
  .output(z.object({ removed: z.boolean() }))
  .handler(async ({ input, context: { tx, member } }) => {
    await getInitiative(tx, input.id);

    const removed = await tx
      .delete(initiativeProjects)
      .where(
        and(
          eq(initiativeProjects.initiativeId, input.id),
          eq(initiativeProjects.projectId, input.projectId),
        ),
      )
      .returning({ projectId: initiativeProjects.projectId });

    await liveSignal(tx, member.orgId, 'initiatives', `initiative.${input.id}`);

    return { removed: removed.length > 0 };
  });

export const initiativeProcedures = {
  list,
  get,
  create,
  update,
  remove,
  addProjects,
  removeProject,
};
