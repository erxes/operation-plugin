import { and, arrayContains, asc, eq, exists, getTableColumns, inArray, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { AUDIT, EVENTS, PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal, publishEvent, recordAudit } from '#/db/core-functions.ts';
import {
  ESTIMATE_TYPES,
  projects,
  statuses,
  STATUS_TYPES,
  tasks,
  teamMembers,
  teams,
  triages,
} from '#/db/schema.ts';
import { removeTrail } from '#/modules/activities/activities.ts';
import { notFound, reads, writes } from '#/orpc.ts';
import { Id, IdList, Removed } from '#/modules/shared.ts';

export const DEFAULT_STATUSES = [
  { name: 'Backlog', type: STATUS_TYPES.backlog, color: '#6B7280' },
  { name: 'Todo', type: STATUS_TYPES.unstarted, color: '#3B82F6' },
  { name: 'In progress', type: STATUS_TYPES.started, color: '#F59E0B' },
  { name: 'Done', type: STATUS_TYPES.completed, color: '#10B981' },
  { name: 'Cancelled', type: STATUS_TYPES.cancelled, color: '#EF4444' },
];

const { orgId, ...columns } = getTableColumns(teams);

const Team = createSelectSchema(teams).omit({ orgId: true });

const MemberIds = z.object({ memberIds: z.array(z.string()) });

export const getTeam = async (tx: Tx, id: string) => {
  const [team] = await tx.select(columns).from(teams).where(eq(teams.id, id));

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
const list = reads(PERMISSIONS.teamView)
  .input(
    z.object({
      mine: z.boolean().optional(),
      triageEnabled: z.boolean().optional(),
      projectId: Id.optional(),
      ids: IdList.optional(),
    }),
  )
  .output(z.array(Team))
  .handler(async ({ input, context: { tx, member } }) => {
    const project = input.projectId
      ? (
          await tx
            .select({ teamIds: projects.teamIds })
            .from(projects)
            .where(eq(projects.id, input.projectId))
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
      .select(columns)
      .from(teams)
      .where(
        and(
          input.mine ? mine : undefined,
          input.triageEnabled ? eq(teams.triageEnabled, true) : undefined,
          project ? inArray(teams.id, project.teamIds) : undefined,
          input.ids ? inArray(teams.id, input.ids) : undefined,
        ),
      )
      .orderBy(asc(teams.createdAt), asc(teams.id));
  });

const get = reads(PERMISSIONS.teamView)
  .input(z.object({ id: Id }))
  .output(Team.extend(MemberIds.shape))
  .handler(async ({ input, context: { tx } }) => {
    const team = await getTeam(tx, input.id);

    return { ...team, memberIds: await teamMemberIds(tx, team.id) };
  });

/** The creator joins the team, with the members given; it starts with the default statuses. */
const create = writes(PERMISSIONS.teamCreate)
  .input(
    Fields.partial()
      .required({ name: true })
      .extend({ memberIds: IdList.default([]) }),
  )
  .output(Team)
  .handler(async ({ input: { memberIds, ...fields }, context: { tx, member } }) => {
    const [team] = await tx
      .insert(teams)
      .values({ ...fields, orgId: member.orgId })
      .returning(columns);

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
  .output(Team)
  .handler(async ({ input: { id, ...fields }, context: { tx, member } }) => {
    const before = await getTeam(tx, id);
    const [team] = await tx.update(teams).set(fields).where(eq(teams.id, id)).returning(columns);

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
  .output(Removed)
  .handler(async ({ input, context: { tx, member } }) => {
    const team = await getTeam(tx, input.id);
    // A project of this team only goes with it; projects of several teams drop it.
    const onlyThisTeam = sql`${projects.teamIds} = array[${input.id}]::text[]`;

    // Tasks and triage requests cascade with the team; their notes and history don't.
    await removeTrail(
      tx,
      tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.teamId, input.id)),
    );
    await removeTrail(
      tx,
      tx.select({ id: triages.id }).from(triages).where(eq(triages.teamId, input.id)),
    );
    await removeTrail(tx, tx.select({ id: projects.id }).from(projects).where(onlyThisTeam));
    await tx.delete(teams).where(eq(teams.id, input.id));
    await tx.delete(projects).where(onlyThisTeam);
    await tx
      .update(projects)
      .set({ teamIds: sql`array_remove(${projects.teamIds}, ${input.id})` })
      .where(arrayContains(projects.teamIds, [input.id]));
    await recordAudit(tx, member, AUDIT.teamRemoved, {
      type: 'team',
      id: team.id,
      label: team.name,
    });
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

/** Who joined and who left the team, in the audit log. */
const membersChanged = async (
  tx: Tx,
  member: { orgId: string; userId: string },
  team: { id: string; name: string },
  added: string[],
  removed: string[],
) => {
  if (added.length === 0 && removed.length === 0) return;

  await recordAudit(tx, member, AUDIT.teamMembersChanged, {
    type: 'team',
    id: team.id,
    label: team.name,
    changes: { added, removed },
  });
};

/** Members of one team, or of several (each member once). */
const members = reads(PERMISSIONS.teamView)
  .input(z.object({ teamIds: z.array(Id).min(1).max(100) }))
  .output(z.array(z.object({ memberId: z.string(), teamId: z.string() })))
  .handler(async ({ input, context: { tx } }) =>
    tx
      .selectDistinctOn([teamMembers.memberId], {
        memberId: teamMembers.memberId,
        teamId: teamMembers.teamId,
      })
      .from(teamMembers)
      .where(inArray(teamMembers.teamId, input.teamIds))
      .orderBy(asc(teamMembers.memberId)),
  );

/** Makes the team's members exactly `memberIds`; those new to it are notified. */
const setMembers = writes(PERMISSIONS.teamMembers)
  .input(z.object({ id: Id, memberIds: IdList }))
  .output(MemberIds)
  .handler(async ({ input, context: { tx, member } }) => {
    const team = await getTeam(tx, input.id);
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

    await membersChanged(tx, member, team, added, removed);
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
  .output(MemberIds)
  .handler(async ({ input, context: { tx, member } }) => {
    const team = await getTeam(tx, input.id);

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

    const addedIds = added.map((row) => row.memberId);

    await membersChanged(tx, member, team, addedIds, []);
    await notifyAdded(
      tx,
      member,
      team,
      addedIds.filter((id) => id !== member.userId),
    );
    await liveSignal(tx, member.orgId, 'teams');

    return { memberIds: await teamMemberIds(tx, team.id) };
  });

const removeMember = writes(PERMISSIONS.teamMembers)
  .input(z.object({ id: Id, memberId: Id }))
  .output(MemberIds)
  .handler(async ({ input, context: { tx, member } }) => {
    const team = await getTeam(tx, input.id);

    const [removed] = await tx
      .delete(teamMembers)
      .where(and(eq(teamMembers.teamId, input.id), eq(teamMembers.memberId, input.memberId)))
      .returning({ memberId: teamMembers.memberId });

    if (!removed) throw notFound('team member');

    await membersChanged(tx, member, team, [], [removed.memberId]);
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
