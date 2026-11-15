import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { AUDIT, EVENTS, PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { ProgressChart } from '#/db/columns.ts';
import { liveSignal, publishEvent, recordAudit, subjectOf } from '#/db/core-functions.ts';
import { projects, tasks, teams } from '#/db/schema.ts';
import { conflict, notFound, refused, reads, writes } from '#/orpc.ts';
import {
  recordActivity,
  recordChanges,
  recordTeamChanges,
  removeTrail,
} from '#/modules/activities/activities.ts';
import {
  progressByAssignee,
  progressByTeam,
  progressChart,
  progressOf,
} from '#/modules/progress.ts';
import { settingsOf } from '#/modules/settings/settings.ts';
import { DateInput, Id, IdList, Priority, Removed } from '#/modules/shared.ts';
import { getTask } from '#/modules/tasks/queries.ts';
import { list, summaries } from './list.ts';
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
  teamIds: z.array(Id).min(1).max(100),
  tagIds: IdList,
  leadId: Id.nullable(),
  memberIds: IdList,
  customerId: Id.nullable(),
  companyId: Id.nullable(),
  startDate: DateInput.nullable(),
  targetDate: DateInput.nullable(),
  propertiesData: z.record(z.string(), z.unknown()),
});

const checkTeams = async (tx: Tx, teamIds: string[]) => {
  const found = await tx.select({ id: teams.id }).from(teams).where(inArray(teams.id, teamIds));

  if (found.length !== new Set(teamIds).size) throw notFound('team');
};

const get = reads(PERMISSIONS.projectView)
  .input(z.object({ id: Id }))
  .output(Project)
  .handler(({ input, context: { tx } }) => getProject(tx, input.id));

/** The project a task was converted into, or null. */
const convertedFrom = reads(PERMISSIONS.projectView)
  .input(z.object({ taskId: Id }))
  .output(Project.nullable())
  .handler(async ({ input, context: { tx } }) => {
    const [project] = await tx
      .select(projectColumns)
      .from(projects)
      .where(eq(projects.convertedFromId, input.taskId));

    return project ?? null;
  });

const created = (tx: Tx, orgId: string, userId: string, project: typeof projects.$inferSelect) =>
  publishEvent(tx, {
    orgId,
    type: EVENTS.projectCreated,
    payload: { project },
    subject: subjectOf(project),
    summary: `Project ${project.name} created`,
    actorUserId: userId,
    entity: { type: 'operation.project', id: project.id },
    link: `/operation/projects/${project.id}`,
    dedupeKey: `project:${project.id}:created`,
  });

export const NewProject = Fields.partial().required({ name: true, teamIds: true }).extend({
  /** A task this project replaces; a task converts once. */
  convertedFromId: Id.optional(),
});

export const createProject = async (
  tx: Tx,
  actor: { orgId: string; userId: string },
  input: z.infer<typeof NewProject>,
) => {
  await checkTeams(tx, input.teamIds);

  if (input.convertedFromId) {
    await getTask(tx, input.convertedFromId);

    const [existing] = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.convertedFromId, input.convertedFromId));

    if (existing) throw conflict('The task was converted to a project already');
  }

  const [project] = await tx
    .insert(projects)
    .values({ ...input, orgId: actor.orgId, createdBy: actor.userId })
    .returning();

  if (!project) throw notFound('project');

  if (project.convertedFromId) {
    await recordActivity(tx, {
      orgId: actor.orgId,
      contentId: project.convertedFromId,
      module: 'CONVERT',
      action: 'CONVERTED',
      newValue: project.id,
      previousValue: project.convertedFromId,
      createdBy: actor.userId,
    });
  }

  await created(tx, actor.orgId, actor.userId, project);
  await liveSignal(tx, actor.orgId, 'projects');

  return project;
};

const create = writes(PERMISSIONS.projectCreate)
  .input(NewProject)
  .output(Project)
  .handler(({ input, context: { tx, member } }) => createProject(tx, member, input));

export const ProjectChanges = Fields.partial();

/** A team leaves only once none of its tasks are in the project. */
export const updateProject = async (
  tx: Tx,
  actor: { orgId: string; userId: string },
  id: string,
  changes: z.infer<typeof ProjectChanges>,
) => {
  const before = await getProject(tx, id);
  const context = { orgId: actor.orgId, contentId: id, userId: actor.userId };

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

    await recordTeamChanges(tx, context, before.teamIds, changes.teamIds);
  }

  const { teamIds: _teams, ...tracked } = changes;

  await recordChanges(tx, context, before, tracked);

  const [project] = await tx.update(projects).set(changes).where(eq(projects.id, id)).returning();

  if (!project) throw notFound('project');

  await liveSignal(tx, actor.orgId, 'projects', `project.${id}`);

  return project;
};

const update = writes(PERMISSIONS.projectUpdate)
  .input(ProjectChanges.extend({ id: Id }))
  .output(Project)
  .handler(({ input: { id, ...changes }, context: { tx, member } }) =>
    updateProject(tx, member, id, changes),
  );

const remove = writes(PERMISSIONS.projectRemove)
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

    await removeTrail(tx, [input.id]);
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
  .input(z.object({ id: Id }))
  .output(ProgressChart)
  .handler(async ({ input, context: { tx } }) => {
    const project = await getProject(tx, input.id);
    const { timezone } = await settingsOf(tx);

    return progressChart(
      tx,
      eq(tasks.projectId, project.id),
      { from: project.startDate ?? project.createdAt, to: project.targetDate },
      timezone,
    );
  });

export const projectProcedures = {
  list,
  summaries,
  get,
  convertedFrom,
  create,
  update,
  remove,
  progress,
  chart,
};
