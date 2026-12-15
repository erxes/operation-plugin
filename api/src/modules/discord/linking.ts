import { and, asc, eq, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import { core, PERMISSIONS } from '#/core.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { discordConnections } from '#/db/discord.ts';
import { refused, writesThroughCore } from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';
import { asMemberError } from './client.ts';
import { checkClientSecret, isClientRefused, type OAuthClient } from './oauth.ts';
import {
  Connection,
  connectionById,
  connectionColumns,
  getConnection,
  removeToken,
} from './store.ts';

// Member linking (Settings › Discord › Servers): with the application's OAuth client secret saved,
// members sign in with Discord and link their accounts, so cards can mention them. Linking is on
// while some server has a secret and is not paused.

/**
 * The server members link through: the first with a client secret, not paused. Null while linking
 * is off.
 */
export const linkingConnection = async (tx: Tx) => {
  const [row] = await tx
    .select({ ...connectionColumns, clientSecretSecretId: discordConnections.clientSecretSecretId })
    .from(discordConnections)
    .where(
      and(
        isNotNull(discordConnections.clientSecretSecretId),
        eq(discordConnections.memberLinkingPaused, false),
      ),
    )
    .orderBy(asc(discordConnections.createdAt), asc(discordConnections.id))
    .limit(1);

  return row ?? null;
};

/** The application's OAuth client, its secret read from core's vault. Never inside a transaction. */
export const oauthClientOf = async (
  orgId: string,
  connection: { applicationId: string; clientSecretSecretId: string },
): Promise<OAuthClient> => ({
  applicationId: connection.applicationId,
  clientSecret: (await core.forOrg(orgId).secrets.read({ id: connection.clientSecretSecretId }))
    .value,
});

/** Discord checks the secret; a refused one is the member's to fix. */
const checked = async (client: OAuthClient, refusal: string) => {
  try {
    await checkClientSecret(client);
  } catch (error) {
    if (isClientRefused(error)) throw refused(refusal);

    throw asMemberError(error);
  }
};

const Secret = z.string().trim().min(1).max(200);

/** Saves the application's client secret once Discord accepts it; saving resumes linking. */
const setClientSecret = writesThroughCore(PERMISSIONS.discordManage)
  .route({
    summary:
      "Save a Discord server's OAuth client secret, checked with Discord, so members can link their accounts; the secret goes to the vault",
  })
  .input(z.object({ connectionId: Id, clientSecret: Secret }))
  .output(Connection)
  .handler(async ({ input, context: { member } }) => {
    const connection = await withOrg(member.orgId, (tx) => getConnection(tx, input.connectionId));

    await checked(
      { applicationId: connection.applicationId, clientSecret: input.clientSecret },
      'Discord refused this client secret. Copy it again from OAuth2 in the Developer Portal.',
    );

    const vault = core.forOrg(member.orgId).secrets;
    const previous = connection.clientSecretSecretId;

    const secretId = previous
      ? (await vault.replace({ id: previous, value: input.clientSecret })).id
      : (await vault.save({ value: input.clientSecret })).id;

    return withOrg(member.orgId, async (tx) => {
      await tx
        .update(discordConnections)
        .set({ clientSecretSecretId: secretId, memberLinkingPaused: false })
        .where(eq(discordConnections.id, connection.id));
      await liveSignal(tx, member.orgId, 'discord');

      return connectionById(tx, connection.id);
    }).catch(async (error: unknown) => {
      if (!previous) await removeToken(member.orgId, secretId);

      throw error;
    });
  });

/** Forgets the client secret: members can't link through this server any more. */
const clearClientSecret = writesThroughCore(PERMISSIONS.discordManage)
  .route({
    summary:
      "Remove a Discord server's OAuth client secret from the vault; members can no longer link through it",
  })
  .input(z.object({ connectionId: Id }))
  .output(Connection)
  .handler(async ({ input, context: { member } }) => {
    const cleared = await withOrg(member.orgId, async (tx) => {
      const { clientSecretSecretId } = await getConnection(tx, input.connectionId);

      await tx
        .update(discordConnections)
        .set({ clientSecretSecretId: null, memberLinkingPaused: false })
        .where(eq(discordConnections.id, input.connectionId));
      await liveSignal(tx, member.orgId, 'discord');

      return {
        secretId: clientSecretSecretId,
        connection: await connectionById(tx, input.connectionId),
      };
    });

    if (cleared.secretId) await removeToken(member.orgId, cleared.secretId);

    return cleared.connection;
  });

/** Pauses member linking and keeps the secret, or resumes it once Discord still accepts the secret. */
const setMemberLinking = writesThroughCore(PERMISSIONS.discordManage)
  .route({
    summary:
      'Pause or resume member linking on a Discord server; resuming checks the saved client secret with Discord',
  })
  .input(z.object({ connectionId: Id, enabled: z.boolean() }))
  .output(Connection)
  .handler(async ({ input, context: { member } }) => {
    const connection = await withOrg(member.orgId, (tx) => getConnection(tx, input.connectionId));

    if (input.enabled) {
      const { clientSecretSecretId } = connection;

      if (!clientSecretSecretId) throw refused('Save the client secret first');

      const client = await oauthClientOf(member.orgId, { ...connection, clientSecretSecretId });

      await checked(
        client,
        'The saved client secret no longer works. Save a new one from OAuth2 in the Developer Portal.',
      );
    }

    return withOrg(member.orgId, async (tx) => {
      await tx
        .update(discordConnections)
        .set({ memberLinkingPaused: !input.enabled })
        .where(eq(discordConnections.id, connection.id));
      await liveSignal(tx, member.orgId, 'discord');

      return connectionById(tx, connection.id);
    });
  });

export const linkingProcedures = { setClientSecret, clearClientSecret, setMemberLinking };
