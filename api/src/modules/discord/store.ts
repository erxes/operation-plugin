import { eq, getTableColumns, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PLUGIN } from '#/config.ts';
import { core } from '#/core.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { discordChannels, discordConnections } from '#/db/discord.ts';
import { discordCustomerChannels } from '#/db/discordCustomers.ts';
import { logger } from '#/logger.ts';
import { found, refused } from '#/orpc.ts';
import { asMemberError, botLeft, describe, isAuthError, mayMeanBotLeft } from './client.ts';

// What the Discord module reads and writes of its own tables and of core's vault, for its
// procedures and its job.

const {
  orgId: _org,
  botTokenSecretId: _secret,
  clientSecretSecretId: _client,
  ...ownConnectionColumns
} = getTableColumns(discordConnections);

const { orgId: _o, ...ownChannelColumns } = getTableColumns(discordChannels);

/**
 * A connection's columns without `orgId` and the secrets' vault ids, as procedures return them,
 * with whether it has a client secret and the address Discord sends members back to after they
 * sign in: core's public route at the organisation's own address. The admin adds that address to
 * the application's OAuth2 redirects in Discord's Developer Portal.
 */
export const connectionColumns = {
  ...ownConnectionColumns,
  hasClientSecret: sql<boolean>`${discordConnections.clientSecretSecretId} is not null`,
  oauthRedirectUri: sql<string>`${discordConnections.webOrigin} || ${`/core/v1/plugins/${PLUGIN}/public/`} || ${discordConnections.orgId} || '/discord/oauth'`,
};

/** A team channel's columns without `orgId`. */
export const channelColumns = ownChannelColumns;

/** A connection as procedures return it: the bot token and client secret never leave the API. */
export const Connection = createSelectSchema(discordConnections)
  .omit({ orgId: true, botTokenSecretId: true, clientSecretSecretId: true })
  .extend({ hasClientSecret: z.boolean(), oauthRedirectUri: z.string() });

/** A connection by id, as procedures return it. */
export const connectionById = async (tx: Tx, id: string) => {
  const [row] = await tx
    .select(connectionColumns)
    .from(discordConnections)
    .where(eq(discordConnections.id, id));

  return found(row, 'Discord connection');
};

/**
 * Holds the server until the transaction ends. A team channel's save and a customer channel's link
 * take it before checking the other side, so two at once can't put one channel on both sides.
 */
export const lockConnection = async (tx: Tx, id: string) => {
  const [row] = await tx
    .select({ id: discordConnections.id })
    .from(discordConnections)
    .where(eq(discordConnections.id, id))
    .for('no key update');

  return found(row, 'Discord connection');
};

/** A team's channel as procedures return it. */
export const TeamChannel = createSelectSchema(discordChannels).omit({ orgId: true });

export type ConnectionRow = typeof discordConnections.$inferSelect;

export const getConnection = async (tx: Tx, id: string) => {
  const [row] = await tx.select().from(discordConnections).where(eq(discordConnections.id, id));

  return found(row, 'Discord connection');
};

export const getChannel = async (tx: Tx, id: string) => {
  const [row] = await tx.select().from(discordChannels).where(eq(discordChannels.id, id));

  return found(row, 'Discord channel');
};

/** The bot token, from core's vault. Never inside a transaction: core may be slow. */
export const readToken = async (orgId: string, secretId: string) =>
  (await core.forOrg(orgId).secrets.read({ id: secretId })).value;

/** Forgets a token in core's vault; a failure leaves it there, logged, and changes nothing else. */
export const removeToken = async (orgId: string, secretId: string) => {
  await core
    .forOrg(orgId)
    .secrets.remove({ id: secretId })
    .catch((error: unknown) => {
      logger.warn(
        { err: error, orgId, secretId },
        'could not remove a Discord token from the vault',
      );
    });
};

/** Why a connection breaks when the bot is no longer in its server. */
const BOT_LEFT =
  'The bot is no longer in this Discord server. Add it back, then update the bot token.';

/**
 * Whether the bot left the connection's server, as Discord answers for the server itself. A check
 * that fails says no: the call's own failure is kept on its channel either way.
 */
const leftServer = async (orgId: string, connectionId: string) => {
  try {
    const [connection] = await withOrg(orgId, (tx) =>
      tx.select().from(discordConnections).where(eq(discordConnections.id, connectionId)),
    );

    if (connection?.status !== 'active') return false;

    return await botLeft(await readToken(orgId, connection.botTokenSecretId), connection.guildId);
  } catch (error) {
    logger.warn(
      { err: error, orgId, connectionId },
      'could not check the bot is in its Discord server',
    );

    return false;
  }
};

/** Why the connection breaks after this failure, or null when it stays as it is. */
const breakReason = async (orgId: string, connectionId: string, error: unknown) => {
  if (isAuthError(error)) return describe(error);

  return mayMeanBotLeft(error) && (await leftServer(orgId, connectionId)) ? BOT_LEFT : null;
};

/**
 * Keeps what a failed Discord call says: a refused token, or a bot that left its server, breaks
 * the connection, so nothing posts until a member updates it, and any failure is the channel's
 * last error. Returns the words.
 */
export const recordFailure = async (
  orgId: string,
  target: { connectionId: string; channelConfigId?: string; customerChannelId?: string },
  error: unknown,
) => {
  const message = describe(error);

  logger.warn({ err: error, orgId, ...target }, 'Discord refused a call');

  const broken = await breakReason(orgId, target.connectionId, error);

  if (!broken && !target.channelConfigId && !target.customerChannelId) return message;

  await withOrg(orgId, async (tx) => {
    if (broken) {
      await tx
        .update(discordConnections)
        .set({ status: 'broken', statusReason: broken })
        .where(eq(discordConnections.id, target.connectionId));
    }

    if (target.channelConfigId) {
      await tx
        .update(discordChannels)
        .set({ lastError: message })
        .where(eq(discordChannels.id, target.channelConfigId));
    }

    if (target.customerChannelId) {
      await tx
        .update(discordCustomerChannels)
        .set({ lastError: message })
        .where(eq(discordCustomerChannels.id, target.customerChannelId));
    }

    await liveSignal(tx, orgId, 'discord');
  });

  return message;
};

/**
 * A member's call to Discord as the connection's bot. A refused token breaks the connection and
 * a channel's failure is kept on it (`recordFailure`); the member hears why.
 */
export const asBot = async <T>(
  orgId: string,
  connection: ConnectionRow,
  channelConfigId: string | undefined,
  call: (token: string) => Promise<T>,
) => {
  if (connection.status === 'broken') {
    throw refused('Discord refused the bot token. Connect the server again with a new token.');
  }

  const token = await readToken(orgId, connection.botTokenSecretId);

  return call(token).catch(async (error: unknown) => {
    await recordFailure(orgId, { connectionId: connection.id, channelConfigId }, error);

    throw asMemberError(error);
  });
};

/**
 * A post went through: the channel's error clears. Undefined when a member removed the channel
 * meanwhile, which leaves a job nothing to do.
 */
export const markSent = (orgId: string, channelConfigId: string) =>
  withOrg(orgId, async (tx) => {
    const [saved] = await tx
      .update(discordChannels)
      .set({ lastSentAt: new Date(), lastError: null })
      .where(eq(discordChannels.id, channelConfigId))
      .returning(channelColumns);

    await liveSignal(tx, orgId, 'discord');

    return saved;
  });

/** `markSent` for a member's procedure, which answers the channel. */
export const recordSent = async (orgId: string, channelConfigId: string) =>
  found(await markSent(orgId, channelConfigId), 'Discord channel');
