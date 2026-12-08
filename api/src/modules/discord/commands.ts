import { enqueueJob } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { JOBS } from '#/jobNames.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { discordConnections } from '#/db/discord.ts';
import { logger } from '#/logger.ts';
import { conflict, refused, writesThroughCore } from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';
import { DiscordError, describe, isRetryable } from './client.ts';
import {
  applicationOf,
  COMMANDS_VERSION,
  interactionsUrl,
  isPublicHttps,
  ownCommands,
  registerCommands,
  setInteractionsUrl,
  unregisterCommands,
} from './commandApi.ts';
import {
  asBot,
  Connection,
  type ConnectionRow,
  connectionById,
  getConnection,
  readToken,
  recordFailure,
} from './store.ts';

// Slash commands in a connected server: turning them on points the bot's Interactions Endpoint URL
// at erxes and registers `/triage` and `/tasks`; turning them off deletes those two. Turning on
// takes over neither an endpoint URL that points elsewhere nor a bot with slash commands of its
// own, which it gets through the Gateway, unless a member asks to take it over (409 otherwise).

/** Discord's "Missing Access": the bot was added without the `applications.commands` scope. */
const MISSING_ACCESS = 50_001;

const guildOf = (connection: ConnectionRow) => ({
  applicationId: connection.applicationId,
  guildId: connection.guildId,
});

/** What failed, in words for the server card. */
const reasonOf = (error: unknown, url: string) => {
  if (error instanceof ORPCError) return error.message;

  if (error instanceof DiscordError && error.code === MISSING_ACCESS) {
    return 'The bot may not add slash commands to this server. Add it again with the applications.commands scope.';
  }

  if (error instanceof DiscordError && error.status === 400) {
    return `Discord could not reach erxes at ${url}. Make sure the address is public and try again.`;
  }

  return describe(error);
};

const saveCommandState = (
  orgId: string,
  connectionId: string,
  state: Partial<typeof discordConnections.$inferInsert>,
) =>
  withOrg(orgId, async (tx) => {
    await tx.update(discordConnections).set(state).where(eq(discordConnections.id, connectionId));
    await liveSignal(tx, orgId, 'discord');
  });

/** How many of the bot's own commands a refusal names. */
const NAMED = 3;

const ownCommandsText = (names: string[]) => {
  const named = names
    .slice(0, NAMED)
    .map((name) => `/${name}`)
    .join(', ');

  const more = names.length > NAMED ? ` and ${names.length - NAMED} more` : '';

  return `This bot has slash commands of its own (${named}${more}). Discord sends them to the bot through the Gateway, and turning slash commands on here sends them to erxes instead, so they stop working. Use a bot made for erxes, or take this one over.`;
};

/** Refuses, with a 409, a bot that something else gets interactions for. */
const checkNotTaken = async (token: string, connection: ConnectionRow, current: string | null) => {
  if (current) {
    throw conflict(
      `This bot sends its interactions to ${current}. Turning slash commands on sends them to erxes instead, so whatever uses that address stops getting them. Use a bot made for erxes, or take this one over.`,
    );
  }

  const own = await ownCommands(token, guildOf(connection));

  if (own.length > 0) throw conflict(ownCommandsText(own));
};

/**
 * Points the bot at erxes and registers the commands. Without `takeOver`, refuses a bot whose
 * endpoint points elsewhere or that has commands of its own.
 */
const register = async (
  orgId: string,
  connection: ConnectionRow,
  url: string,
  takeOver: boolean,
) => {
  if (!isPublicHttps(connection.webOrigin)) {
    throw refused(
      `Discord sends slash commands only to a public https address, and erxes is at ${connection.webOrigin}. Connect the server from erxes at its public https address.`,
    );
  }

  const token = await readToken(orgId, connection.botTokenSecretId);
  const app = await applicationOf(token);
  const current = app.interactions_endpoint_url ?? null;

  if (current !== url && !takeOver) await checkNotTaken(token, connection, current);

  // Discord checks the address with a PING signed by this key before it saves it.
  await saveCommandState(orgId, connection.id, { publicKey: app.verify_key });

  if (current !== url) await setInteractionsUrl(token, url);

  await registerCommands(token, guildOf(connection));
};

/**
 * Turns slash commands on. A failure keeps the connection, stores why on it and returns the error
 * to throw: a 409 when the member may take the bot over. Null when they are on.
 */
export const turnOnCommands = async (orgId: string, connectionId: string, takeOver = false) => {
  const connection = await withOrg(orgId, (tx) => getConnection(tx, connectionId));
  const url = interactionsUrl(connection.webOrigin, orgId);

  try {
    await register(orgId, connection, url, takeOver);
  } catch (error) {
    if (!(error instanceof ORPCError)) await recordFailure(orgId, { connectionId }, error);

    const reason = reasonOf(error, url);

    await saveCommandState(orgId, connectionId, { commandsError: reason });

    return error instanceof ORPCError ? error : refused(reason);
  }

  await saveCommandState(orgId, connectionId, {
    commandsRegisteredAt: new Date(),
    commandsVersion: COMMANDS_VERSION,
    commandsError: null,
  });

  return null;
};

/** Turns them on when they are off: after a server connects or a customer channel is linked. */
export const turnOnIfOff = async (
  orgId: string,
  connection: { id: string; commandsRegisteredAt: Date | null },
) => {
  if (!connection.commandsRegisteredAt) await turnOnCommands(orgId, connection.id);
};

/**
 * Lets go of a bot the server no longer uses (disconnected, or switched to another bot): deletes
 * its two commands, and clears its endpoint URL when it is erxes' and no other server of the
 * organisation uses the application. Best effort: a failure is logged and blocks nothing.
 */
export const releaseBot = async (orgId: string, connection: ConnectionRow, token: string) => {
  const failed = (step: string) => (error: unknown) => {
    logger.warn(
      { err: error, orgId, connectionId: connection.id, step },
      'could not release a Discord bot',
    );
  };

  if (connection.commandsRegisteredAt) {
    await unregisterCommands(token, guildOf(connection)).catch(failed('commands'));
  }

  const [shared] = await withOrg(orgId, (tx) =>
    tx
      .select({ id: discordConnections.id })
      .from(discordConnections)
      .where(
        and(
          eq(discordConnections.applicationId, connection.applicationId),
          ne(discordConnections.id, connection.id),
        ),
      )
      .limit(1),
  );

  if (shared) return;

  const url = interactionsUrl(connection.webOrigin, orgId);

  await applicationOf(token)
    .then((app) => (app.interactions_endpoint_url === url ? setInteractionsUrl(token, null) : null))
    .catch(failed('endpoint'));
};

/**
 * Queues a re-registration when the server has older definitions than these, at most once a
 * minute per server: the key names the minute.
 */
export const queueCommandsSync = async (tx: Tx, orgId: string, connection: ConnectionRow) => {
  if (!connection.commandsRegisteredAt || connection.commandsVersion === COMMANDS_VERSION) return;

  await enqueueJob(tx, {
    orgId,
    name: JOBS.discordCommands,
    payload: { connectionId: connection.id },
    dedupeKey: `${connection.id}:${Math.floor(Date.now() / 60_000)}`,
  });
};

/** The `discord.commands` job: registers the current definitions in a server that has old ones. */
export const syncCommands = async (orgId: string, payload: unknown) => {
  const { connectionId } = z.object({ connectionId: z.string() }).parse(payload);

  const [connection] = await withOrg(orgId, (tx) =>
    tx.select().from(discordConnections).where(eq(discordConnections.id, connectionId)),
  );

  if (
    connection?.status !== 'active' ||
    !connection.commandsRegisteredAt ||
    connection.commandsVersion === COMMANDS_VERSION
  ) {
    return;
  }

  try {
    await registerCommands(
      await readToken(orgId, connection.botTokenSecretId),
      guildOf(connection),
    );
  } catch (error) {
    const reason = await recordFailure(orgId, { connectionId }, error);

    if (isRetryable(error)) throw error;

    await saveCommandState(orgId, connectionId, { commandsError: reason });

    return;
  }

  await saveCommandState(orgId, connectionId, {
    commandsVersion: COMMANDS_VERSION,
    commandsError: null,
  });
};

const enableCommands = writesThroughCore(PERMISSIONS.discordManage)
  .route({
    summary:
      "Turn on Discord slash commands in a server: points the bot's Interactions Endpoint URL at erxes and registers /triage and /tasks. 409 when the bot's endpoint points elsewhere or it has commands of its own; takeOver: true turns them on anyway",
  })
  .input(z.object({ connectionId: Id, takeOver: z.boolean().optional() }))
  .output(Connection)
  .handler(async ({ input, context: { member } }) => {
    const refusal = await turnOnCommands(member.orgId, input.connectionId, input.takeOver ?? false);

    if (refusal) throw refusal;

    return withOrg(member.orgId, (tx) => connectionById(tx, input.connectionId));
  });

const disableCommands = writesThroughCore(PERMISSIONS.discordManage)
  .route({
    summary: 'Turn off Discord slash commands in a server: deletes /triage and /tasks there',
  })
  .input(z.object({ connectionId: Id }))
  .output(Connection)
  .handler(async ({ input, context: { member } }) => {
    const connection = await withOrg(member.orgId, (tx) => getConnection(tx, input.connectionId));

    await asBot(member.orgId, connection, undefined, (token) =>
      unregisterCommands(token, guildOf(connection)).catch((error: unknown) => {
        // The bot lost the scope: Discord has no commands of it to delete.
        if (!(error instanceof DiscordError && error.code === MISSING_ACCESS)) throw error;
      }),
    );

    await saveCommandState(member.orgId, connection.id, {
      commandsRegisteredAt: null,
      commandsVersion: null,
      commandsError: null,
    });

    return withOrg(member.orgId, (tx) => connectionById(tx, input.connectionId));
  });

export const commandProcedures = { enableCommands, disableCommands };
