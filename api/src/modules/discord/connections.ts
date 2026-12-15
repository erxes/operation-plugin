import { asc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { AUDIT, core, PERMISSIONS } from '#/core.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import { inOrder } from '#/lib/sequence.ts';
import { liveSignal, recordAudit } from '#/db/core-functions.ts';
import { discordChannels, discordConnections, discordMessages } from '#/db/discord.ts';
import { discordCustomerChannels } from '#/db/discordCustomers.ts';
import { logger } from '#/logger.ts';
import { found, reads, readsOutside, refused, writesThroughCore } from '#/orpc.ts';
import { Id, WebOrigin } from '#/modules/shared.ts';
import {
  application,
  asMemberError,
  botGuilds,
  botUser,
  cleanToken,
  DiscordError,
  GUILD_PAGE,
  guild,
  iconUrl,
  isAuthError,
  Snowflake,
} from './client.ts';
import { releaseBot, turnOnCommands } from './commands.ts';
import {
  Connection,
  type ConnectionRow,
  connectionById,
  connectionColumns,
  getConnection,
  readToken,
  removeToken,
} from './store.ts';

// Settings › Discord: the servers the organisation's bots post to. A member pastes a bot token,
// picks one of the bot's servers, and the token goes to core's vault.

const Token = z.string().trim().min(1).max(200);

/**
 * A pasted token Discord refused, said the same for a new server and an update; anything else is
 * said as any member's call is.
 */
const asTokenError = (error: unknown) =>
  isAuthError(error)
    ? refused('Discord refused this token. Check it and paste it again.')
    : asMemberError(error);

const connections = reads(PERMISSIONS.discordManage)
  .route({ summary: 'List the Discord servers the organisation is connected to, without tokens' })
  .input(z.object({}))
  .output(z.array(Connection))
  .handler(({ context: { tx } }) =>
    tx
      .select(connectionColumns)
      .from(discordConnections)
      .orderBy(asc(discordConnections.guildName)),
  );

const Guild = z.object({
  id: Snowflake,
  name: z.string(),
  iconUrl: z.string().nullable(),
  /** The organisation is connected to it already: connecting again updates the token. */
  connected: z.boolean(),
});

/** Checks a bot token before connecting: who the bot is, and a page of its servers. */
const botGuildsOf = readsOutside(PERMISSIONS.discordManage)
  .route({
    summary:
      'Check a Discord bot token: the bot, its application, and a page of 200 servers it is in',
  })
  .input(z.object({ token: Token, after: Snowflake.optional() }))
  .output(
    z.object({
      bot: z.object({ id: Snowflake, username: z.string() }),
      application: z.object({ id: Snowflake, name: z.string() }),
      guilds: z.array(Guild),
      /** Pass as `after` for the next page; null on the last. */
      next: Snowflake.nullable(),
    }),
  )
  .handler(async ({ input, context: { member } }) => {
    const token = cleanToken(input.token);

    const [bot, app, page] = await Promise.all([
      botUser(token),
      application(token),
      botGuilds(token, input.after),
    ]).catch((error: unknown) => {
      throw asTokenError(error);
    });

    const ids = page.map((server) => server.id);

    const connected = new Set(
      ids.length === 0
        ? []
        : (
            await withOrg(member.orgId, (tx) =>
              tx
                .select({ guildId: discordConnections.guildId })
                .from(discordConnections)
                .where(inArray(discordConnections.guildId, ids)),
            )
          ).map((row) => row.guildId),
    );

    return {
      bot: { id: bot.id, username: bot.username },
      application: { id: app.id, name: app.name },
      guilds: page.map((server) => ({
        id: server.id,
        name: server.name,
        iconUrl: iconUrl(server),
        connected: connected.has(server.id),
      })),
      next: page.length === GUILD_PAGE ? (page.at(-1)?.id ?? null) : null,
    };
  });

/** What Discord says about the bot and the server, or why it can't connect. */
const inspect = async (token: string, guildId: string) => {
  try {
    return await Promise.all([botUser(token), application(token), guild(token, guildId)]);
  } catch (error) {
    if (error instanceof DiscordError && (error.status === 403 || error.status === 404)) {
      throw refused('Add the bot to this Discord server before connecting it');
    }

    throw asTokenError(error);
  }
};

/** Keeps the token in core's vault: in place of the server's old one, or as a new secret. */
const sealToken = async (orgId: string, token: string, previousId: string | undefined) => {
  const vault = core.forOrg(orgId).secrets;

  if (previousId)
    return { id: (await vault.replace({ id: previousId, value: token })).id, created: false };

  return { id: (await vault.save({ value: token })).id, created: true };
};

/** The bot a server stops using, with its token: null when the vault can't give it, logged. */
const oldBotOf = async (orgId: string, connection: ConnectionRow) => {
  const token = await readToken(orgId, connection.botTokenSecretId).catch((error: unknown) => {
    logger.warn(
      { err: error, orgId, connectionId: connection.id },
      'could not read a Discord bot token to release the bot',
    );

    return null;
  });

  return token ? { connection, token } : null;
};

/**
 * A different bot can't edit the old bot's cards, and the old application's client secret means
 * nothing to the new one: both are forgotten. Returns the old secret's vault id.
 */
const forgetOldBot = async (tx: Tx, connectionId: string, clientSecretSecretId: string | null) => {
  const channels = tx
    .select({ id: discordChannels.id })
    .from(discordChannels)
    .where(eq(discordChannels.connectionId, connectionId));

  await tx.delete(discordMessages).where(inArray(discordMessages.configId, channels));
  await tx
    .update(discordConnections)
    .set({
      clientSecretSecretId: null,
      memberLinkingPaused: false,
      commandsRegisteredAt: null,
      commandsVersion: null,
      commandsError: null,
    })
    .where(eq(discordConnections.id, connectionId));

  return clientSecretSecretId;
};

/**
 * Connects a server, or updates its token: Discord checks the token and that the bot is in the
 * server. A different bot can't edit the old bot's cards, so they are forgotten and posted anew.
 */
const connect = writesThroughCore(PERMISSIONS.discordManage)
  .route({
    summary:
      'Connect a Discord server with a bot token, or update its token; the token goes to the vault; records audit',
  })
  .input(z.object({ token: Token, guildId: Snowflake, webOrigin: WebOrigin }))
  .output(Connection)
  .handler(async ({ input, context: { member } }) => {
    const token = cleanToken(input.token);
    const [bot, app, server] = await inspect(token, input.guildId);

    const [previous] = await withOrg(member.orgId, (tx) =>
      tx.select().from(discordConnections).where(eq(discordConnections.guildId, server.id)),
    );

    // A new bot: the old one is let go once this one is saved, with its token read before the
    // vault replaces it.
    const switched = !previous || previous.applicationId !== app.id;
    const oldBot = previous && switched ? await oldBotOf(member.orgId, previous) : null;

    const secret = await sealToken(member.orgId, token, previous?.botTokenSecretId);

    const values = {
      guildName: server.name,
      guildIconUrl: iconUrl(server),
      applicationId: app.id,
      publicKey: app.verify_key,
      botUserId: bot.id,
      botUsername: bot.username,
      botTokenSecretId: secret.id,
      webOrigin: input.webOrigin,
      status: 'active' as const,
      statusReason: null,
    };

    const saved = await withOrg(member.orgId, async (tx) => {
      // Locked, so a connect beside this one can't swap the token between the read and the write.
      const [current] = await tx
        .select()
        .from(discordConnections)
        .where(eq(discordConnections.guildId, server.id))
        .for('update');

      const [row] = await tx
        .insert(discordConnections)
        .values({ ...values, orgId: member.orgId, guildId: server.id, createdBy: member.userId })
        .onConflictDoUpdate({
          target: [discordConnections.orgId, discordConnections.guildId],
          set: values,
        })
        .returning();

      const connection = found(row, 'Discord connection');

      const oldClientSecret =
        current && current.applicationId !== app.id
          ? await forgetOldBot(tx, connection.id, current.clientSecretSecretId)
          : null;

      await recordAudit(tx, member, AUDIT.discordConnected, {
        type: 'discord_connection',
        id: connection.id,
        label: connection.guildName,
      });
      await liveSignal(tx, member.orgId, 'discord');

      return {
        connection: await connectionById(tx, connection.id),
        replaced: [current?.botTokenSecretId, oldClientSecret],
      };
    }).catch(async (error: unknown) => {
      if (secret.created) await removeToken(member.orgId, secret.id);

      throw error;
    });

    await inOrder(
      saved.replaced.filter((id): id is string => Boolean(id) && id !== secret.id),
      (id) => removeToken(member.orgId, id),
    );

    if (oldBot) await releaseBot(member.orgId, oldBot.connection, oldBot.token);

    if (!switched) return saved.connection;

    // A new server, or a new bot, turns slash commands on; a failure is kept on the connection.
    await turnOnCommands(member.orgId, saved.connection.id);

    return withOrg(member.orgId, (tx) => connectionById(tx, saved.connection.id));
  });

/** A server's customers report through it: unlink their channels first. */
const checkNoCustomerChannels = async (tx: Tx, connectionId: string) => {
  const [linked] = await tx
    .select({ id: discordCustomerChannels.id })
    .from(discordCustomerChannels)
    .where(eq(discordCustomerChannels.connectionId, connectionId))
    .limit(1);

  if (linked) {
    throw refused("Unlink this server's customer channels before disconnecting it");
  }
};

/** Forgets a server: its team channels, their cards and the bot token in the vault. */
const disconnect = writesThroughCore(PERMISSIONS.discordManage)
  .route({
    summary:
      "Disconnect a Discord server: removes its team channels, their cards' mapping and the bot token; records audit",
  })
  .input(z.object({ id: Id }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { member } }) => {
    const current = await withOrg(member.orgId, async (tx) => {
      await checkNoCustomerChannels(tx, input.id);

      return getConnection(tx, input.id);
    });

    const oldBot = await oldBotOf(member.orgId, current);

    if (oldBot) await releaseBot(member.orgId, oldBot.connection, oldBot.token);

    const removed = await withOrg(member.orgId, async (tx) => {
      await checkNoCustomerChannels(tx, input.id);

      const [row] = await tx
        .delete(discordConnections)
        .where(eq(discordConnections.id, input.id))
        .returning();

      const connection = found(row, 'Discord connection');

      await recordAudit(tx, member, AUDIT.discordDisconnected, {
        type: 'discord_connection',
        id: connection.id,
        label: connection.guildName,
      });
      await liveSignal(tx, member.orgId, 'discord');

      return connection;
    });

    await removeToken(member.orgId, removed.botTokenSecretId);

    if (removed.clientSecretSecretId) await removeToken(member.orgId, removed.clientSecretSecretId);

    return { id: removed.id };
  });

export const connectionProcedures = { connections, botGuilds: botGuildsOf, connect, disconnect };
