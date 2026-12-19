import { eq, getTableColumns } from 'drizzle-orm';
import { z } from 'zod';
import { AUDIT } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import type { Tx } from '#/db/client.ts';
import { publishEvent, recordAudit } from '#/db/core-functions.ts';
import { teamMembers, teams } from '#/db/schema.ts';
import { notFound } from '#/orpc.ts';

// What other modules read and lock of a team, and what its membership changes publish.

const { orgId: _orgId, ...columns } = getTableColumns(teams);

/** A team's columns without `orgId`, as procedures return them. */
export const teamColumns = columns;

export const MemberIds = z.object({ memberIds: z.array(z.string()) });

/** `ENG`: the first letters of the team's name, up to four; a task is `ENG-12`. */
export const teamKey = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0))
    .join('')
    .slice(0, 4)
    .toUpperCase() || 'T';

/** The team as procedures return it: with its key. */
export const withKey = <T extends { name: string }>(team: T) => ({
  ...team,
  key: teamKey(team.name),
});

export const getTeam = async (tx: Tx, id: string) => {
  const [team] = await tx.select(columns).from(teams).where(eq(teams.id, id));

  if (!team) throw notFound('team');

  return team;
};

/**
 * Locks the team's row until the transaction ends, so numbering its tasks, requests and cycles,
 * and starting, ending or moving its cycles, happen one at a time per team.
 */
export const lockTeam = async (tx: Tx, teamId: string) => {
  const [team] = await tx
    .select({ id: teams.id })
    .from(teams)
    .where(eq(teams.id, teamId))
    .for('update');

  if (!team) throw notFound('team');
};

export const teamMemberIds = async (tx: Tx, teamId: string) =>
  (
    await tx
      .select({ memberId: teamMembers.memberId })
      .from(teamMembers)
      .where(eq(teamMembers.teamId, teamId))
  ).map((row) => row.memberId);

export const notifyAdded = async (
  tx: Tx,
  member: { orgId: string; userId: string; agentKeyId?: string },
  team: { id: string; name: string },
  userIds: string[],
) => {
  if (userIds.length === 0) return;

  await publishEvent(tx, {
    orgId: member.orgId,
    type: EVENTS.teamMemberAdded,
    payload: { teamId: team.id, memberIds: userIds },
    actorUserId: member.userId,
    agentKeyId: member.agentKeyId,
    link: `/operation/team/${team.id}`,
    notify: {
      userIds,
      title: `You were added to ${team.name}`,
      link: `/operation/team/${team.id}`,
    },
  });
};

/** Who joined and who left the team, in the audit log. */
export const membersChanged = async (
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
