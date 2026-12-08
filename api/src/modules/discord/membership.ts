import { inOrder } from '#/lib/sequence.ts';
import { logger } from '#/logger.ts';
import { type DiscordUser, guildMember } from './client.ts';
import { type ConnectionRow, readToken } from './store.ts';

// Whether linked members are in the servers that post their cards. Every check goes through here:
// one call per account and server, one at a time, and a server stops at its first failure, so a
// long team never bursts into Discord's rate limit.

/** What the servers say about each Discord account: in all, out of one, or unknown. */
export type Membership = {
  inServer: Map<string, boolean | null>;
  /** The accounts as the servers name them now, for keeping the stored names fresh. */
  seen: Map<string, DiscordUser>;
};

/** What one server says about each account; an account it could not check is missing. */
const checkServer = async (
  orgId: string,
  connection: ConnectionRow,
  discordUserIds: string[],
  seen: Map<string, DiscordUser>,
) => {
  const answers = new Map<string, boolean>();
  let stopped = false;

  const failed = (error: unknown) => {
    stopped = true;
    logger.warn(
      { err: error, orgId, connectionId: connection.id },
      'could not check who is in a Discord server',
    );

    return undefined;
  };

  const token = await readToken(orgId, connection.botTokenSecretId).catch(failed);

  await inOrder(discordUserIds, async (discordUserId) => {
    if (stopped || !token) return;

    const member = await guildMember(token, connection.guildId, discordUserId).catch(failed);

    // Undefined: the check failed, and this server says nothing more.
    if (member === undefined) return;

    answers.set(discordUserId, Boolean(member));

    if (member) seen.set(discordUserId, member.user);
  });

  return answers;
};

/**
 * Checks each account in each active server: in all of them is true, out of any is false, and
 * anything else (no server, a failed check) is unknown.
 */
export const membershipOf = async (
  orgId: string,
  connections: ConnectionRow[],
  discordUserIds: string[],
): Promise<Membership> => {
  const seen = new Map<string, DiscordUser>();
  const servers: Map<string, boolean>[] = [];
  const active = connections.filter((connection) => connection.status === 'active');

  await inOrder(active, async (connection) => {
    servers.push(await checkServer(orgId, connection, discordUserIds, seen));
  });

  const inServer = new Map(
    discordUserIds.map((id) => {
      const answers = servers.map((server) => server.get(id));

      if (answers.includes(false)) return [id, false] as const;

      return [id, answers.length > 0 && answers.every(Boolean) ? true : null] as const;
    }),
  );

  return { inServer, seen };
};
