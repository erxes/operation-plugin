import { and, arrayContains, asc, eq, exists, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { EVENTS, PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal, publishEvent } from '#/db/core-functions.ts';
import {
  ESTIMATE_TYPES,
  projects,
  statuses,
  STATUS_TYPES,
  tasks,
  teamMembers,
  teams,
} from '#/db/schema.ts';
import { notFound, reads, writes } from '#/orpc.ts';
import { Id, IdList } from '#/modules/shared.ts';

export const DEFAULT_STATUSES = [
  { name: 'Backlog', type: STATUS_TYPES.backlog, color: '#6B7280' },
  { name: 'Todo', type: STATUS_TYPES.unstarted, color: '#3B82F6' },
  { name: 'In progress', type: STATUS_TYPES.started, color: '#F59E0B' },
  { name: 'Done', type: STATUS_TYPES.completed, color: '#10B981' },
  { name: 'Cancelled', type: STATUS_TYPES.cancelled, color: '#EF4444' },
];

export const getTeam = async (tx: Tx, orgId: string, id: string) => {
  const [team] = await tx
    .select()
    .from(teams)
    .where(and(eq(teams.id, id), eq(teams.orgId, orgId)));

  if (!team) throw notFound('team');

  return team;
};

export const teamMemberIds = async (tx: Tx, teamId: string) =>
  (
    await tx
      .select({ memberId: teamMembers.memberId })
      .from(teamMembers)
      .where(eq(teamMembers.teamId, teamId))
  ).map((row) => row.memberId);

const Fields = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000),
  icon: z.string().trim().min(1).max(60),
  estimateType: z.number().int().min(1).max(4),
  cycleEnabled: z.boolean(),
  triageEnabled: z.boolean(),
});

/**
 * Teams, oldest first. `mine`: the member's own teams; `triageEnabled`: those
 * taking triage requests; `projectId`: the project's teams.
 */
const list = reads()
  .input(
    z.object({
      mine: z.boolean().optional(),
      triageEnabled: z.boolean().optional(),
      projectId: Id.optional(),
      ids: IdList.optional(),
    }),
  )
  .handler(async ({ input, context: { tx, member } }) => {
    const project = input.projectId
      ? (
          await tx
            .select({ teamIds: projects.teamIds })
            .from(projects)
            .where(and(eq(projects.id, input.projectId), eq(projects.orgId, member.orgId)))
        )[0]
      : undefined;

    if (input.projectId && !project) return [];

    const mine = exists(
      tx
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, teams.id), eq(teamMembers.memberId, member.userId))),
    );

    return tx
      .select()
      .from(teams)
      .where(
        and(
          eq(teams.orgId, member.orgId),
          input.mine ? mine : undefined,
          input.triageEnabled ? eq(teams.triageEnabled, true) : undefined,
          project ? inArray(teams.id, project.teamIds) : undefined,
          input.ids ? inArray(teams.id, input.ids) : undefined,
        ),
      )
      .orderBy(asc(teams.createdAt), asc(teams.id));
  });

const get = reads()
  .input(z.object({ id: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    const team = await getTeam(tx, member.orgId, input.id);

    return { ...team, memberIds: await teamMemberIds(tx, team.id) };
  });

/** The creator joins the team, with the members given; it starts with the default statuses. */
const create = writes(PERMISSIONS.teamCreate)
  .input(
    Fields.partial()
      .required({ name: true })
      .extend({ memberIds: IdList.default([]) }),
  )
  .handler(async ({ input: { memberIds, ...fields }, context: { tx, member } }) => {
    const [team] = await tx
      .insert(teams)
      .values({ ...fields, orgId: member.orgId })
      .returning();

    if (!team) throw notFound('team');

    const members = [...new Set([member.userId, ...memberIds])];

    await tx
      .insert(teamMembers)
      .values(members.map((memberId) => ({ teamId: team.id, memberId, orgId: member.orgId })));
    await tx
      .insert(statuses)
      .values(
        DEFAULT_STATUSES.map((status) => ({ ...status, orgId: member.orgId, teamId: team.id })),
      );
    await notifyAdded(
      tx,
      member,
      team,
      members.filter((id) => id !== member.userId),
    );
    await liveSignal(tx, member.orgId, 'teams');

    return team;
  });

const update = writes(PERMISSIONS.teamUpdate)
  .input(Fields.partial().extend({ id: Id }))
  .handler(async ({ input: { id, ...fields }, context: { tx, member } }) => {
    const before = await getTeam(tx, member.orgId, id);
    const [team] = await tx
      .update(teams)
      .set(fields)
      .where(and(eq(teams.id, id), eq(teams.orgId, member.orgId)))
      .returning();

    // Estimates switched off: the team's tasks lose theirs.
    if (
      fields.estimateType === ESTIMATE_TYPES.notInUse &&
      before.estimateType !== ESTIMATE_TYPES.notInUse
    ) {
      await tx.update(tasks).set({ estimatePoint: null }).where(eq(tasks.teamId, id));
    }

    await liveSignal(tx, member.orgId, 'teams');

    return team ?? before;
  });

/** Deletes the team with its statuses, cycles, tasks, triage and templates. */
const remove = writes(PERMISSIONS.teamRemove)
  .input(z.object({ id: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    await getTeam(tx, member.orgId, input.id);
    await tx.delete(teams).where(and(eq(teams.id, input.id), eq(teams.orgId, member.orgId)));
    // A project of this team only goes with it; projects of several teams drop it.
    await tx
      .delete(projects)
      .where(
        and(
          eq(projects.orgId, member.orgId),
          sql`${projects.teamIds} = array[${input.id}]::text[]`,
        ),
      );
    await tx
      .update(projects)
      .set({ teamIds: sql`array_remove(${projects.teamIds}, ${input.id})` })
      .where(and(eq(projects.orgId, member.orgId), arrayContains(projects.teamIds, [input.id])));
    await liveSignal(tx, member.orgId, 'teams', 'tasks', 'projects');

    return { id: input.id };
  });

const notifyAdded = async (
  tx: Tx,
  member: { orgId: string; userId: string },
  team: { id: string; name: string },
  userIds: string[],
) => {
  if (userIds.length === 0) return;

  await publishEvent(tx, {
    orgId: member.orgId,
    type: EVENTS.teamMemberAdded,
    payload: { teamId: team.id, memberIds: userIds },
    actorUserId: member.userId,
    entity: { type: 'operation.team', id: team.id },
    link: `/operation/team/${team.id}`,
    notify: {
      userIds,
      title: `You were added to ${team.name}`,
      link: `/operation/team/${team.id}`,
    },
  });
};

/** Members of one team, or of several (each member once). */
const members = reads()
  .input(z.object({ teamIds: z.array(Id).min(1).max(100) }))
  .handler(async ({ input, context: { tx, member } }) =>
    tx
      .selectDistinctOn([teamMembers.memberId], {
        memberId: teamMembers.memberId,
        teamId: teamMembers.teamId,
      })
      .from(teamMembers)
      .where(and(eq(teamMembers.orgId, member.orgId), inArray(teamMembers.teamId, input.teamIds)))
      .orderBy(asc(teamMembers.memberId)),
  );

/** Makes the team's members exactly `memberIds`; those new to it are notified. */
const setMembers = writes(PERMISSIONS.teamMembers)
  .input(z.object({ id: Id, memberIds: IdList }))
  .handler(async ({ input, context: { tx, member } }) => {
    const team = await getTeam(tx, member.orgId, input.id);
    const current = await teamMemberIds(tx, team.id);
    const wanted = [...new Set(input.memberIds)];
    const added = wanted.filter((id) => !current.includes(id));
    const removed = current.filter((id) => !wanted.includes(id));

    if (added.length) {
      await tx
        .insert(teamMembers)
        .values(added.map((memberId) => ({ teamId: team.id, memberId, orgId: member.orgId })));
    }

    if (removed.length) {
      await tx
        .delete(teamMembers)
        .where(and(eq(teamMembers.teamId, team.id), inArray(teamMembers.memberId, removed)));
    }

    await notifyAdded(
      tx,
      member,
      team,
      added.filter((id) => id !== member.userId),
    );
    await liveSignal(tx, member.orgId, 'teams');

    return { memberIds: wanted };
  });

const addMembers = writes(PERMISSIONS.teamMembers)
  .input(z.object({ id: Id, memberIds: IdList.min(1) }))
  .handler(async ({ input, context: { tx, member } }) => {
    const team = await getTeam(tx, member.orgId, input.id);
    const added = await tx
      .insert(teamMembers)
      .values(
        [...new Set(input.memberIds)].map((memberId) => ({
          teamId: team.id,
          memberId,
          orgId: member.orgId,
        })),
      )
      .onConflictDoNothing()
      .returning({ memberId: teamMembers.memberId });

    await notifyAdded(
      tx,
      member,
      team,
      added.map((row) => row.memberId).filter((id) => id !== member.userId),
    );
    await liveSignal(tx, member.orgId, 'teams');

    return { memberIds: await teamMemberIds(tx, team.id) };
  });

const removeMember = writes(PERMISSIONS.teamMembers)
  .input(z.object({ id: Id, memberId: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    await getTeam(tx, member.orgId, input.id);
    const [removed] = await tx
      .delete(teamMembers)
      .where(and(eq(teamMembers.teamId, input.id), eq(teamMembers.memberId, input.memberId)))
      .returning();

    if (!removed) throw notFound('team member');

    await liveSignal(tx, member.orgId, 'teams');

    return { memberIds: await teamMemberIds(tx, input.id) };
  });

export const teamProcedures = {
  list,
  get,
  create,
  update,
  remove,
  members,
  setMembers,
  addMembers,
  removeMember,
};
