import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { AUDIT, core, PERMISSIONS, TIMELINES } from '#/core.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import { DatedChart } from '#/db/columns.ts';
import { liveSignal, recordAudit } from '#/db/core-functions.ts';
import { projects, tasks, teams } from '#/db/schema.ts';
import { conflict, notFound, refused, reads, writes, writesThroughCore } from '#/orpc.ts';
import {
  checkNewProperties,
  FieldValues,
  FieldValuesPatch,
  patchProperties,
  PropertiesPatch,
  valuesOf,
} from '#/modules/properties.ts';
import {
  dayIn,
  progressByAssignee,
  progressByTeam,
  progressChart,
  progressOf,
} from '#/modules/progress.ts';
import { settingsOf } from '#/modules/settings/settings.ts';
import {
  changesOf,
  checkDates,
  DateInput,
  Id,
  IdList,
  Priority,
  Removed,
  UniqueIds,
} from '#/modules/shared.ts';
import { checkTags } from '#/modules/tags/tags.ts';
import { publishConverted } from '#/modules/tasks/events.ts';
import { getTask } from '#/modules/tasks/queries.ts';
import { publishProjectChanges, publishProjectCreated } from './events.ts';
import { counts, list, summaries } from './list.ts';
import { Project, projectColumns, ProjectProgress } from './schemas.ts';

export const getProject = async (tx: Tx, id: string) => {
  const [project] = await tx.select().from(projects).where(eq(projects.id, id));

  if (!project) throw notFound('project');

  return project;
};

const Fields = z.object({
  name: z.string().trim().min(1).max(500),
  description: z.string().max(200_000).nullable(),
  icon: z.string().trim().max(60).nullable(),
  status: z.number().int().min(1).max(5),
  priority: Priority,
  teamIds: UniqueIds,
  tagIds: IdList,
  leadId: Id.nullable(),
  memberIds: IdList,
  customerId: Id.nullable(),
  companyId: Id.nullable(),
  startDate: DateInput.nullable(),
  targetDate: DateInput.nullable(),
});

const checkTeams = async (tx: Tx, teamIds: string[]) => {
  const found = await tx.select({ id: teams.id }).from(teams).where(inArray(teams.id, teamIds));

  if (found.length !== teamIds.length) throw notFound('team');
};

const get = reads(PERMISSIONS.projectView)
  .route({ summary: 'Get one project by id' })
  .input(z.object({ id: Id }))
  .output(Project)
  .handler(({ input, context: { tx } }) => getProject(tx, input.id));

/** The project a task was converted into, or null. */
const convertedFrom = reads(PERMISSIONS.projectView)
  .route({ summary: 'Get the project a task was converted into, or null' })
  .input(z.object({ taskId: Id }))
  .output(Project.nullable())
  .handler(async ({ input, context: { tx } }) => {
    const [project] = await tx
      .select(projectColumns)
      .from(projects)
      .where(eq(projects.convertedFromId, input.taskId));

    return project ?? null;
  });

export const NewProject = Fields.partial().required({ name: true, teamIds: true }).extend({
  /** A task this project replaces; a task converts once. */
  convertedFromId: Id.optional(),
});

/** The fields' values `create` checked through core come with the project it inserts. */
type CheckedNew = z.infer<typeof NewProject> & { propertiesData?: Record<string, unknown> };

export const createProject = async (
  tx: Tx,
  actor: { orgId: string; userId: string; agentKeyId?: string },
  input: CheckedNew,
) => {
  checkDates(input.startDate, input.targetDate);
  await checkTeams(tx, input.teamIds);
  await checkTags(tx, input.tagIds);

  const source = input.convertedFromId ? await getTask(tx, input.convertedFromId) : null;

  if (source) {
    const [existing] = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.convertedFromId, source.id));

    if (existing) throw conflict('The task was converted to a project already');
  }

  const [project] = await tx
    .insert(projects)
    .values({ ...input, orgId: actor.orgId, createdBy: actor.userId })
    .returning();

  if (!project) throw notFound('project');

  if (source) await publishConverted(tx, actor, source, project);

  await publishProjectCreated(tx, actor, project);
  await liveSignal(tx, actor.orgId, 'projects');

  return project;
};

const create = writesThroughCore(PERMISSIONS.projectCreate)
  .route({
    summary:
      'Create a project across one or more teams, optionally converted from a task (once per task)',
  })
  .input(NewProject.extend({ propertiesData: FieldValuesPatch.default({}) }))
  .output(Project)
  .handler(async ({ input, context: { member } }) => {
    // Core checks the fields' values before the project gets them, as its own create forms do.
    const propertiesData = await checkNewProperties(member, {
      recordType: TIMELINES.project,
      patch: input.propertiesData,
      appliesTo: { team: input.teamIds },
      check: (ask) => core.forOrg(member.orgId).dataValues.check(ask),
    });

    return withOrg(member.orgId, (tx) => createProject(tx, member, { ...input, propertiesData }));
  });

export const ProjectChanges = Fields.partial();

/** Field values are set only once core has checked them: `setProperties`. */
type CheckedChanges = z.infer<typeof ProjectChanges> & { propertiesData?: Record<string, unknown> };

/** A team leaves only once none of its tasks are in the project. */
export const updateProject = async (
  tx: Tx,
  actor: { orgId: string; userId: string; agentKeyId?: string },
  id: string,
  changes: CheckedChanges,
) => {
  const before = await getProject(tx, id);

  checkDates(
    changes.startDate === undefined ? before.startDate : changes.startDate,
    changes.targetDate === undefined ? before.targetDate : changes.targetDate,
  );
  await checkTags(tx, changes.tagIds);

  if (changes.teamIds) {
    await checkTeams(tx, changes.teamIds);
    const leaving = before.teamIds.filter((teamId) => !changes.teamIds?.includes(teamId));

    const [stays] = leaving.length
      ? await tx
          .select({ id: tasks.id })
          .from(tasks)
          .where(and(eq(tasks.projectId, id), inArray(tasks.teamId, leaving)))
          .limit(1)
      : [];

    if (stays) throw refused("A team with tasks in the project can't leave it");
  }

  const [project] = await tx
    .update(projects)
    .set(changesOf(changes))
    .where(eq(projects.id, id))
    .returning();

  if (!project) throw notFound('project');

  await publishProjectChanges(tx, actor, project, before);
  await liveSignal(tx, actor.orgId, 'projects', `project.${id}`);

  return project;
};

const update = writes(PERMISSIONS.projectUpdate)
  .route({
    summary: "Change a project; a team can leave it only once none of the team's tasks are in it",
  })
  .input(ProjectChanges.extend({ id: Id }))
  .output(Project)
  .handler(({ input: { id, ...changes }, context: { tx, member } }) =>
    updateProject(tx, member, id, changes),
  );

const remove = writes(PERMISSIONS.projectRemove)
  .route({
    summary: 'Delete a project for good and record it in the audit log; refused while it has tasks',
  })
  .input(z.object({ id: Id }))
  .output(Removed)
  .handler(async ({ input, context: { tx, member } }) => {
    const project = await getProject(tx, input.id);

    const [task] = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.projectId, input.id))
      .limit(1);

    if (task) throw conflict('The project has tasks: move or delete them first');

    await tx.delete(projects).where(eq(projects.id, input.id));
    await recordAudit(tx, member, AUDIT.projectRemoved, {
      type: 'project',
      id: project.id,
      label: project.name,
    });
    await liveSignal(tx, member.orgId, 'projects');

    return { id: input.id };
  });

/** Scope, started and completed, in total, by assignee and by team. */
const progress = reads(PERMISSIONS.projectView)
  .route({
    summary:
      "Get a project's total, started and completed scope (estimate points), in total, by assignee and by team",
  })
  .input(z.object({ id: Id }))
  .output(ProjectProgress)
  .handler(async ({ input, context: { tx } }) => {
    await getProject(tx, input.id);
    const where = eq(tasks.projectId, input.id);

    return {
      total: await progressOf(tx, where),
      byAssignee: await progressByAssignee(tx, where),
      byTeam: await progressByTeam(tx, where),
    };
  });

/** Cumulative started and completed scope per day, from its start (or creation) to its target. */
const chart = reads(PERMISSIONS.projectView)
  .route({
    summary:
      "Get a project's cumulative started and completed scope per day (YYYY-MM-DD in the operation time zone), start to target",
  })
  .input(z.object({ id: Id }))
  .output(DatedChart)
  .handler(async ({ input, context: { tx } }) => {
    const project = await getProject(tx, input.id);
    const { timezone } = await settingsOf(tx);

    const daily = await progressChart(
      tx,
      eq(tasks.projectId, project.id),
      { from: project.startDate ?? project.createdAt, to: project.targetDate },
      timezone,
    );

    return { ...daily, today: dayIn(new Date(), timezone) };
  });

/** The project's Data Extensions values by field id, for its Fields tab. */
const properties = reads(PERMISSIONS.projectView)
  .route({ summary: "Get a project's field values, keyed by field id" })
  .input(z.object({ id: Id }))
  .output(FieldValues)
  .handler(async ({ input, context: { tx } }) =>
    valuesOf((await getProject(tx, input.id)).propertiesData),
  );

/** Changes field values once core has checked them; answers the project's values. */
const setProperties = writesThroughCore(PERMISSIONS.projectUpdate)
  .route({
    summary: "Change a project's field values after core checks them, and return all its values",
  })
  .input(PropertiesPatch)
  .output(FieldValues)
  .handler(({ input: { id, patch }, context: { member } }) =>
    patchProperties(
      member,
      {
        recordType: TIMELINES.project,
        patch,
        check: (input) => core.forOrg(member.orgId).dataValues.check(input),
      },
      {
        read: async (tx) => {
          const project = await getProject(tx, id);

          return { data: project.propertiesData, appliesTo: { team: project.teamIds } };
        },
        save: async (tx, propertiesData) =>
          (await updateProject(tx, member, id, { propertiesData })).propertiesData,
      },
    ),
  );

export const projectProcedures = {
  list,
  counts,
  summaries,
  get,
  convertedFrom,
  create,
  update,
  remove,
  progress,
  chart,
  properties,
  setProperties,
};
