import { asc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { EVENTS, PERMISSIONS } from '#/core.ts';
import { withOrg } from '#/db/client.ts';
import { liveSignal, publishEvent } from '#/db/core-functions.ts';
import { discordChannels, discordConnections, discordMembers } from '#/db/discord.ts';
import { teamMembers } from '#/db/schema.ts';
import { inOrder } from '#/lib/sequence.ts';
import { found, readsOutside, refused, writes } from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';
import { getTeam } from '#/modules/teams/service.ts';
import { ACCOUNT_PATH, DiscordMember, memberColumns } from './accounts.ts';
import { avatarUrl } from './client.ts';
import { linkingConnection } from './linking.ts';
import { membershipOf } from './membership.ts';

// A team's members and their Discord accounts (team settings › Discord): who linked one, whether
// they are in the servers the team posts to, and reminding or unlinking them.

/** What the team, its links and the servers it posts to are, read in one transaction. */
const teamOf = (orgId: string, teamId: string) =>
  withOrg(orgId, async (tx) => {
    await getTeam(tx, teamId);

    const userIds = (
      await tx
        .select({ userId: teamMembers.memberId })
        .from(teamMembers)
        .where(eq(teamMembers.teamId, teamId))
        .orderBy(asc(teamMembers.createdAt), asc(teamMembers.memberId))
    ).map((row) => row.userId);

    const links =
      userIds.length === 0
        ? []
        : await tx
            .select(memberColumns)
            .from(discordMembers)
            .where(inArray(discordMembers.userId, userIds));

    const posting = tx
      .selectDistinct({ id: discordChannels.connectionId })
      .from(discordChannels)
      .where(eq(discordChannels.teamId, teamId));

    const connections = await tx
      .select()
      .from(discordConnections)
      .where(inArray(discordConnections.id, posting));

    return { userIds, links, connections, linking: await linkingConnection(tx) };
  });

/** Keeps the names and avatars the servers show now. */
const refreshed = async (
  orgId: string,
  links: z.infer<typeof DiscordMember>[],
  seen: Awaited<ReturnType<typeof membershipOf>>['seen'],
) => {
  const changed = links.flatMap((link) => {
    const user = seen.get(link.discordUserId);

    if (!user) return [];

    const fresh = {
      username: user.username,
      displayName: user.global_name ?? null,
      avatarUrl: avatarUrl(user),
    };

    const same =
      fresh.username === link.username &&
      fresh.displayName === link.displayName &&
      fresh.avatarUrl === link.avatarUrl;

    return same ? [] : [{ id: link.id, fresh }];
  });

  if (changed.length > 0) {
    await withOrg(orgId, (tx) =>
      inOrder(changed, ({ id, fresh }) =>
        tx.update(discordMembers).set(fresh).where(eq(discordMembers.id, id)),
      ),
    );
  }

  const byId = new Map(changed.map(({ id, fresh }) => [id, fresh]));

  return links.map((link) => ({ ...link, ...byId.get(link.id) }));
};

const teamMembersOf = readsOutside(PERMISSIONS.discordManage)
  .route({
    summary:
      "List a team's members with their linked Discord accounts and whether each is in the servers the team posts to",
  })
  .input(z.object({ teamId: Id }))
  .output(
    z.object({
      linkingEnabled: z.boolean(),
      members: z.array(
        z.object({
          userId: z.string(),
          link: DiscordMember.nullable(),
          /** In every server the team posts to; false when out of one, null when unknown. */
          inServer: z.boolean().nullable(),
        }),
      ),
    }),
  )
  .handler(async ({ input, context: { member } }) => {
    const team = await teamOf(member.orgId, input.teamId);

    const membership = await membershipOf(
      member.orgId,
      team.connections,
      team.links.map((link) => link.discordUserId),
    );

    const links = new Map(
      (await refreshed(member.orgId, team.links, membership.seen)).map((link) => [
        link.userId,
        link,
      ]),
    );

    return {
      linkingEnabled: Boolean(team.linking),
      members: team.userIds.map((userId) => {
        const link = links.get(userId) ?? null;

        return {
          userId,
          link,
          inServer: link ? (membership.inServer.get(link.discordUserId) ?? null) : null,
        };
      }),
    };
  });

const unlinkMember = writes(PERMISSIONS.discordManage)
  .route({ summary: "Unlink a member's Discord account" })
  .input(z.object({ userId: Id }))
  .output(z.object({ userId: z.string() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const [removed] = await tx
      .delete(discordMembers)
      .where(eq(discordMembers.userId, input.userId))
      .returning({ userId: discordMembers.userId });

    await liveSignal(tx, member.orgId, 'discord');

    return found(removed, 'linked Discord account');
  });

/** Sends a team member a notification that asks them to link their Discord account. */
const remindMember = writes(PERMISSIONS.discordManage)
  .route({
    summary:
      'Notify a team member who has not linked a Discord account to link one, from My account',
  })
  .input(z.object({ userId: Id }))
  .output(z.object({ userId: z.string() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const [inTeam] = await tx
      .select({ userId: teamMembers.memberId })
      .from(teamMembers)
      .where(eq(teamMembers.memberId, input.userId))
      .limit(1);

    found(inTeam, 'team member');

    const [linked] = await tx
      .select({ id: discordMembers.id })
      .from(discordMembers)
      .where(eq(discordMembers.userId, input.userId));

    if (linked) throw refused('This member has linked a Discord account already.');

    if (!(await linkingConnection(tx))) {
      throw refused('Discord account linking is not set up yet. Save a client secret first.');
    }

    await publishEvent(tx, {
      orgId: member.orgId,
      type: EVENTS.discordLinkRequested,
      payload: { userId: input.userId },
      summary: 'Asked to link a Discord account',
      actorUserId: member.userId,
      notify: {
        userIds: [input.userId],
        title: 'Link your Discord account',
        body: 'Link it so Discord mentions you when a task is assigned to you.',
        link: ACCOUNT_PATH,
      },
    });

    return { userId: input.userId };
  });

export const memberProcedures = { teamMembers: teamMembersOf, unlinkMember, remindMember };
