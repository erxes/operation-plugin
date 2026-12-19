import { and, desc, eq, getTableColumns, isNull, lt, or, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PERMISSIONS, TIMELINES } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import { liveSignal, publishEvent, publishEvents } from '#/db/core-functions.ts';
import { projectUpdates } from '#/db/planning.ts';
import { HEALTHS, PROJECT_STATUSES } from '#/db/projectStatus.ts';
import { projects } from '#/db/schema.ts';
import { notFound, reads, refused, writes } from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';
import { about, type TimelineActor } from '#/modules/timeline.ts';
import { projectLink } from './events.ts';
import { getProject } from './projects.ts';

// A project's updates say how it is going: on track, at risk or off track, and why. The latest
// one's health shows on the project; its lead and members hear of each new one, and a lead whose
// started project has gone a week without one is reminded on Monday.

const { orgId: _org, ...columns } = getTableColumns(projectUpdates);

export const ProjectUpdate = createSelectSchema(projectUpdates).omit({ orgId: true });

const Health = z.enum(HEALTHS);

const HEALTH_WORDS = { onTrack: 'on track', atRisk: 'at risk', offTrack: 'off track' } as const;

/** A week without an update: the reminder's threshold. */
const WEEK = 7 * 86_400_000;

/** The project's health and its time are its latest update's; none without one. */
const refreshHealth = async (tx: Tx, projectId: string) => {
  const [latest] = await tx
    .select({ health: projectUpdates.health, createdAt: projectUpdates.createdAt })
    .from(projectUpdates)
    .where(eq(projectUpdates.projectId, projectId))
    .orderBy(desc(projectUpdates.createdAt), desc(projectUpdates.id))
    .limit(1);

  await tx
    .update(projects)
    // Health follows the updates: it is not a change to the project's own fields.
    .set({
      health: latest?.health ?? null,
      healthUpdatedAt: latest?.createdAt ?? null,
      updatedAt: sql`${projects.updatedAt}`,
    })
    .where(eq(projects.id, projectId));
};

/** An update its author may change: anyone else is refused. */
const ownUpdate = async (tx: Tx, id: string, userId: string | undefined) => {
  const [update] = await tx.select().from(projectUpdates).where(eq(projectUpdates.id, id));

  if (!update) throw notFound('project update');

  if (update.createdBy !== userId) throw refused('Only its author can change an update');

  return update;
};

const list = reads(PERMISSIONS.projectView)
  .route({ summary: "List a project's updates, newest first" })
  .input(z.object({ projectId: Id }))
  .output(z.array(ProjectUpdate))
  .handler(async ({ input, context: { tx } }) => {
    await getProject(tx, input.projectId);

    return tx
      .select(columns)
      .from(projectUpdates)
      .where(eq(projectUpdates.projectId, input.projectId))
      .orderBy(desc(projectUpdates.createdAt), desc(projectUpdates.id));
  });

const Body = z.string().trim().min(1).max(20_000);

const post = writes(PERMISSIONS.projectUpdate)
  .route({
    summary:
      "Post an update on a project with its health; it becomes the project's health, and its lead and members hear of it",
  })
  .input(z.object({ projectId: Id, health: Health, body: Body }))
  .output(ProjectUpdate)
  .handler(async ({ input, context: { tx, member } }) => {
    const project = await getProject(tx, input.projectId);

    const [update] = await tx
      .insert(projectUpdates)
      .values({ ...input, orgId: member.orgId, createdBy: member.userId ?? null })
      .returning();

    if (!update) throw notFound('project update');

    await refreshHealth(tx, project.id);

    const listeners = [project.leadId, ...project.memberIds].filter(
      (id): id is string => Boolean(id) && id !== member.userId,
    );

    const summary = `${project.name} is ${HEALTH_WORDS[update.health]}`;

    await publishEvent(
      tx,
      about(
        member,
        {
          entityType: TIMELINES.project,
          id: project.id,
          link: projectLink(project.id),
          fields: { projectId: project.id, name: project.name, health: update.health },
        },
        {
          type: EVENTS.projectUpdatePosted,
          summary,
          payload: { updateId: update.id, body: update.body },
          dedupeKey: `project:${project.id}:update:${update.id}`,
          notify: listeners.length
            ? { userIds: [...new Set(listeners)], title: summary, link: projectLink(project.id) }
            : undefined,
        },
      ),
    );
    await liveSignal(tx, member.orgId, 'projects', `project.${project.id}`);

    return update;
  });

const edit = writes(PERMISSIONS.projectUpdate)
  .route({ summary: 'Change your own project update: its health or text' })
  .input(z.object({ id: Id, health: Health.optional(), body: Body.optional() }))
  .output(ProjectUpdate)
  .handler(async ({ input: { id, ...changes }, context: { tx, member } }) => {
    const before = await ownUpdate(tx, id, member.userId);

    const [update] = await tx
      .update(projectUpdates)
      .set(changes)
      .where(eq(projectUpdates.id, id))
      .returning();

    if (!update) throw notFound('project update');

    await refreshHealth(tx, before.projectId);
    await liveSignal(tx, member.orgId, 'projects', `project.${before.projectId}`);

    return update;
  });

const remove = writes(PERMISSIONS.projectUpdate)
  .route({ summary: 'Delete your own project update; the project takes the health before it' })
  .input(z.object({ id: Id }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const update = await ownUpdate(tx, input.id, member.userId);

    await tx.delete(projectUpdates).where(eq(projectUpdates.id, update.id));
    await refreshHealth(tx, update.projectId);
    await liveSignal(tx, member.orgId, 'projects', `project.${update.projectId}`);

    return { id: update.id };
  });

/**
 * Tells the lead of each started project with no update in a week, once a week. The week is in
 * the dedupe key, so a retried run sends nothing twice.
 */
export const remindUpdates = async (orgId: string, now = new Date()) =>
  withOrg(orgId, async (tx) => {
    const weekAgo = new Date(now.getTime() - WEEK);

    const due = await tx
      .select({ id: projects.id, name: projects.name, leadId: projects.leadId })
      .from(projects)
      .where(
        and(
          eq(projects.status, PROJECT_STATUSES.started),
          sql`${projects.leadId} is not null`,
          or(
            lt(projects.healthUpdatedAt, weekAgo),
            and(isNull(projects.healthUpdatedAt), lt(projects.createdAt, weekAgo)),
          ),
        ),
      );

    const week = Math.floor(now.getTime() / WEEK);
    const actor: TimelineActor = { orgId };

    await publishEvents(
      tx,
      due.map((project) =>
        about(
          actor,
          {
            entityType: TIMELINES.project,
            id: project.id,
            link: projectLink(project.id),
            fields: { projectId: project.id, name: project.name },
          },
          {
            type: EVENTS.projectUpdateDue,
            summary: `${project.name} has had no update for a week`,
            dedupeKey: `project:${project.id}:update-due:${week}`,
            notify: project.leadId
              ? {
                  userIds: [project.leadId],
                  title: `Post an update on ${project.name}`,
                  link: projectLink(project.id),
                }
              : undefined,
          },
        ),
      ),
    );

    return due.length;
  });

export const projectUpdateProcedures = {
  updates: list,
  postUpdate: post,
  editUpdate: edit,
  removeUpdate: remove,
};
