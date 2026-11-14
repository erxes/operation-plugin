import {
  and,
  arrayContains,
  arrayOverlaps,
  eq,
  gte,
  ilike,
  inArray,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';
import { EVENTS, PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal, publishEvent, subjectOf } from '#/db/core-functions.ts';
import { projects, STATUS_TYPES, tasks, teamMembers, teams } from '#/db/schema.ts';
import { conflict, notFound, refused, reads, writes } from '#/orpc.ts';
import {
  recordActivity,
  recordChanges,
  recordTeamChanges,
} from '#/modules/activities/activities.ts';
import {
  progressByAssignee,
  progressByTeam,
  progressChart,
  progressOf,
} from '#/modules/progress.ts';
import { settingsOf } from '#/modules/settings/settings.ts';
import {
  afterCursor,
  contains,
  DateInput,
  decodeCursor,
  Id,
  IdList,
  orderOf,
  PageInput,
  pageOf,
  Priority,
} from '#/modules/shared.ts';
import { getTask } from '#/modules/tasks/service.ts';

export const getProject = async (tx: Tx, orgId: string, id: string) => {
  const [project] = await tx
    .select()
    .from(projects)
    .where(and(eq(projects.id, id), eq(projects.orgId, orgId)));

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

const checkTeams = async (tx: Tx, orgId: string, teamIds: string[]) => {
  const found = await tx
    .select({ id: teams.id })
    .from(teams)
    .where(and(eq(teams.orgId, orgId), inArray(teams.id, teamIds)));

  if (found.length !== new Set(teamIds).size) throw notFound('team');
};

const KEYS = [
  { column: projects.status },
  { column: projects.createdAt, desc: true, cast: 'timestamptz' as const },
  { column: projects.id, desc: true },
];

/**
 * Projects by status (in progress first), newest first. Without `teamIds`,
 * `mine` gives the projects of the member's teams and those they lead or are in.
 */
const list = reads()
  .input(
    PageInput.extend({
      ids: IdList.optional(),
      search: z.string().trim().max(200).optional(),
      status: z.number().int().min(1).max(5).optional(),
      priority: Priority.optional(),
      teamIds: IdList.optional(),
      tagIds: IdList.optional(),
      leadId: Id.optional(),
      /** Led by this member or with them in it. */
      memberId: Id.optional(),
      customerId: Id.optional(),
      companyId: Id.optional(),
      startsFrom: DateInput.optional(),
      targetFrom: DateInput.optional(),
      mine: z.boolean().optional(),
      /** Not completed or cancelled; `keepId` stays in the list, as a picker's current value. */
      active: z.boolean().optional(),
      keepId: Id.optional(),
    }),
  )
  .handler(async ({ input, context: { tx, member } }) => {
    const myTeams = tx
      .select({ teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(eq(teamMembers.memberId, member.userId));
    const active = notInArray(projects.status, [STATUS_TYPES.completed, STATUS_TYPES.cancelled]);
    const rows = await tx
      .select()
      .from(projects)
      .where(
        and(
          eq(projects.orgId, member.orgId),
          input.ids ? inArray(projects.id, input.ids) : undefined,
          input.search ? ilike(projects.name, contains(input.search)) : undefined,
          input.status ? eq(projects.status, input.status) : undefined,
          input.priority === undefined ? undefined : eq(projects.priority, input.priority),
          input.teamIds?.length ? arrayOverlaps(projects.teamIds, input.teamIds) : undefined,
          input.tagIds?.length ? arrayOverlaps(projects.tagIds, input.tagIds) : undefined,
          input.leadId ? eq(projects.leadId, input.leadId) : undefined,
          input.memberId
            ? or(
                eq(projects.leadId, input.memberId),
                arrayContains(projects.memberIds, [input.memberId]),
              )
            : undefined,
          input.customerId ? eq(projects.customerId, input.customerId) : undefined,
          input.companyId ? eq(projects.companyId, input.companyId) : undefined,
          input.startsFrom ? gte(projects.startDate, input.startsFrom) : undefined,
          input.targetFrom ? gte(projects.targetDate, input.targetFrom) : undefined,
          input.mine && !input.teamIds?.length
            ? or(
                sql`${projects.teamIds} && array(${myTeams})`,
                eq(projects.leadId, member.userId),
                arrayContains(projects.memberIds, [member.userId]),
              )
            : undefined,
          input.active
            ? input.keepId
              ? or(active, eq(projects.id, input.keepId))
              : active
            : undefined,
          afterCursor(KEYS, decodeCursor(input.cursor)),
        ),
      )
      .orderBy(...orderOf(KEYS))
      .limit(input.limit + 1);

    return pageOf(rows, input.limit, (row) => [row.status, row.createdAt.toISOString(), row.id]);
  });

const get = reads()
  .input(z.object({ id: Id }))
  .handler(({ input, context: { tx, member } }) => getProject(tx, member.orgId, input.id));

/** The project a task was converted into, or null. */
const convertedFrom = reads()
  .input(z.object({ taskId: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    const [project] = await tx
      .select()
      .from(projects)
      .where(and(eq(projects.orgId, member.orgId), eq(projects.convertedFromId, input.taskId)));

    return project ?? null;
  });

const created = (tx: Tx, orgId: string, userId: string, project: typeof projects.$inferSelect) =>
  publishEvent(tx, {
    orgId,
    type: EVENTS.projectCreated,
    payload: { project },
    subject: subjectOf(project),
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
  await checkTeams(tx, actor.orgId, input.teamIds);

  if (input.convertedFromId) {
    await getTask(tx, actor.orgId, input.convertedFromId);
    const [existing] = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(
        and(eq(projects.orgId, actor.orgId), eq(projects.convertedFromId, input.convertedFromId)),
      );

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
  .handler(({ input, context: { tx, member } }) => createProject(tx, member, input));

/** A team leaves only once none of its tasks are in the project. */
const update = writes(PERMISSIONS.projectUpdate)
  .input(Fields.partial().extend({ id: Id }))
  .handler(async ({ input: { id, ...changes }, context: { tx, member } }) => {
    const before = await getProject(tx, member.orgId, id);
    const context = { orgId: member.orgId, contentId: id, userId: member.userId };

    if (changes.teamIds) {
      await checkTeams(tx, member.orgId, changes.teamIds);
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

    if (project.status === STATUS_TYPES.completed && before.status !== STATUS_TYPES.completed) {
      await publishEvent(tx, {
        orgId: member.orgId,
        type: EVENTS.projectCompleted,
        payload: { project },
        actorUserId: member.userId,
        entity: { type: 'operation.project', id },
        link: `/operation/projects/${id}`,
        dedupeKey: `project:${id}:completed:${project.updatedAt.getTime()}`,
      });
    }

    await liveSignal(tx, member.orgId, 'projects', `project.${id}`);

    return project;
  });

const remove = writes(PERMISSIONS.projectRemove)
  .input(z.object({ id: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    await getProject(tx, member.orgId, input.id);
    const [task] = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.projectId, input.id))
      .limit(1);

    if (task) throw conflict('The project has tasks: move or delete them first');

    await tx.delete(projects).where(eq(projects.id, input.id));
    await liveSignal(tx, member.orgId, 'projects');

    return { id: input.id };
  });

/** Scope, started and completed, in total, by assignee and by team. */
const progress = reads()
  .input(z.object({ id: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    await getProject(tx, member.orgId, input.id);
    const where = and(eq(tasks.orgId, member.orgId), eq(tasks.projectId, input.id));

    return {
      total: await progressOf(tx, where),
      byAssignee: await progressByAssignee(tx, where),
      byTeam: await progressByTeam(tx, where),
    };
  });

/** Cumulative started and completed scope per day, from its start (or creation) to its target. */
const chart = reads()
  .input(z.object({ id: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    const project = await getProject(tx, member.orgId, input.id);
    const { timezone } = await settingsOf(tx, member.orgId);

    return progressChart(
      tx,
      and(eq(tasks.orgId, member.orgId), eq(tasks.projectId, project.id)),
      { from: project.startDate ?? project.createdAt, to: project.targetDate },
      timezone,
    );
  });

export const projectProcedures = {
  list,
  get,
  convertedFrom,
  create,
  update,
  remove,
  progress,
  chart,
};
