import { and, asc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { teamMembers } from '#/db/schema.ts';
import { notFound, reads, writes } from '#/orpc.ts';
import { Id, IdList } from '#/modules/shared.ts';
import { getTeam, MemberIds, membersChanged, notifyAdded, teamMemberIds } from './service.ts';

/** Members of one team, or of several (each member once). */
const members = reads(PERMISSIONS.teamView)
  .route({ summary: 'List the members of one or more teams (up to 100), each member once' })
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
  .route({
    summary:
      'Set the members of a team to exactly the given ids; notifies those added and records audit',
  })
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
  .route({
    summary: 'Add members to a team, skipping those already in it; notifies them and records audit',
  })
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
  .route({ summary: 'Remove one member from a team and record audit' })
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

export const memberProcedures = { members, setMembers, addMembers, removeMember };
