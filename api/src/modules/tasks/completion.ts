import { asc, count, eq, inArray, ne, sql, type SQL } from 'drizzle-orm';
import { TIMELINES } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import type { Tx } from '#/db/client.ts';
import { publishEvent } from '#/db/core-functions.ts';
import { milestones, projects, STATUS_TYPES, tasks, teams } from '#/db/schema.ts';
import type { TimelineActor as Actor } from '#/modules/timeline.ts';

type Task = typeof tasks.$inferSelect;

// What a newly completed task can complete with it: its project, its milestone
// and its team's work. As in the old plugin, each is complete when it has
// tasks and every one of them is completed.

const openCount = () =>
  sql<number>`count(*) filter (where ${ne(tasks.statusType, STATUS_TYPES.completed)})::int`;

const allCompleted = async (tx: Tx, scope: SQL) => {
  const [counts] = await tx.select({ total: count(), open: openCount() }).from(tasks).where(scope);

  return Boolean(counts && counts.total > 0 && counts.open === 0);
};

/** Whether every milestone in `ids` has tasks and all of them completed. */
const allMilestonesReached = async (tx: Tx, ids: string[]) => {
  if (ids.length === 0) return true;

  const reached = await tx
    .select({ id: tasks.milestoneId })
    .from(tasks)
    .where(inArray(tasks.milestoneId, ids))
    .groupBy(tasks.milestoneId)
    .having(sql`${openCount()} = 0`);

  return reached.length === ids.length;
};

const projectCompleted = async (tx: Tx, actor: Actor, task: Task, projectId: string) => {
  const [project] = await tx.select().from(projects).where(eq(projects.id, projectId));

  if (!project) return;

  await publishEvent(tx, {
    orgId: actor.orgId,
    type: EVENTS.projectCompleted,
    payload: { projectId, name: project.name, lastTaskId: task.id },
    summary: `${project.name} completed`,
    actorUserId: actor.userId,
    agentKeyId: actor.agentKeyId,
    entityType: TIMELINES.project,
    entityId: projectId,
    link: `/operation/projects/${projectId}`,
    dedupeKey: `project:${projectId}:completed:${task.updatedAt.getTime()}`,
  });
};

/**
 * `isFirst` and `isLast` place the milestone in its project's order (target
 * date, then creation), and `allReached` says every milestone of the project
 * is reached now, so automation conditions cover the old trigger's modes.
 */
const milestoneReached = async (tx: Tx, actor: Actor, task: Task, milestoneId: string) => {
  const [milestone] = await tx.select().from(milestones).where(eq(milestones.id, milestoneId));

  if (!milestone) return;

  const ordered = await tx
    .select({ id: milestones.id })
    .from(milestones)
    .where(eq(milestones.projectId, milestone.projectId))
    .orderBy(asc(milestones.targetDate), asc(milestones.createdAt), asc(milestones.id));

  const allReached = await allMilestonesReached(
    tx,
    ordered.map((row) => row.id).filter((id) => id !== milestoneId),
  );

  await publishEvent(tx, {
    orgId: actor.orgId,
    type: EVENTS.milestoneReached,
    payload: {
      milestoneId,
      name: milestone.name,
      projectId: milestone.projectId,
      isFirst: ordered[0]?.id === milestoneId,
      isLast: ordered.at(-1)?.id === milestoneId,
      allReached,
      lastTaskId: task.id,
    },
    summary: `Milestone ${milestone.name} reached`,
    actorUserId: actor.userId,
    agentKeyId: actor.agentKeyId,
    entityType: TIMELINES.project,
    entityId: milestone.projectId,
    link: `/operation/projects/${milestone.projectId}`,
    dedupeKey: `milestone:${milestoneId}:reached:${task.updatedAt.getTime()}`,
  });
};

const teamWorkCompleted = async (tx: Tx, actor: Actor, task: Task) => {
  const [team] = await tx.select().from(teams).where(eq(teams.id, task.teamId));

  if (!team) return;

  await publishEvent(tx, {
    orgId: actor.orgId,
    type: EVENTS.teamWorkCompleted,
    payload: { teamId: team.id, name: team.name, lastTaskId: task.id },
    actorUserId: actor.userId,
    agentKeyId: actor.agentKeyId,
    link: `/operation/team/${team.id}/tasks`,
    dedupeKey: `team:${team.id}:work_completed:${task.updatedAt.getTime()}`,
  });
};

/** Publishes what `task`, just completed, completed with it. */
export const completionEvents = async (tx: Tx, actor: Actor, task: Task) => {
  const { projectId, milestoneId } = task;

  if (projectId && (await allCompleted(tx, eq(tasks.projectId, projectId)))) {
    await projectCompleted(tx, actor, task, projectId);
  }

  if (milestoneId && (await allCompleted(tx, eq(tasks.milestoneId, milestoneId)))) {
    await milestoneReached(tx, actor, task, milestoneId);
  }

  if (await allCompleted(tx, eq(tasks.teamId, task.teamId))) {
    await teamWorkCompleted(tx, actor, task);
  }
};
