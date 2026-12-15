import { createHash, randomBytes } from 'node:crypto';
import { and, eq, getTableColumns, lt, ne } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { uniqueViolation, withOrg } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { discordLinkStarts, discordMembers } from '#/db/discord.ts';
import { conflict, found, reads, refused, writes, writesThroughCore } from '#/orpc.ts';
import { linkingConnection } from './linking.ts';
import { authorizeUrl } from './oauth.ts';

// A member's own Discord account (Settings › Discord › My account): they sign in with Discord,
// come back to erxes, and confirm it there. The callback never links by itself: a sign-in started
// by someone else can't link their Discord account to the member who opens the link.

/** Where a member's own Discord account is in erxes. */
export const ACCOUNT_PATH = '/operation/settings/discord?tab=account';

/** A sign-in started here works for 10 minutes, and so does confirming it after Discord's callback. */
export const LINK_START_MS = 10 * 60_000;

/** 24 random bytes in base64url: a sign-in's state, and the token its callback returns. */
export const linkToken = () => randomBytes(24).toString('base64url');

/** What a sign-in keeps of the token its callback returns: only its SHA-256. */
export const linkTokenHash = (token: string) =>
  createHash('sha256').update(token).digest('base64url');

const { orgId: _org, ...ownMemberColumns } = getTableColumns(discordMembers);

/** A linked account's columns without `orgId`. */
export const memberColumns = ownMemberColumns;

/** A member's linked Discord account. */
export const DiscordMember = createSelectSchema(discordMembers).omit({ orgId: true });

const NOT_SET_UP =
  'Discord account linking is not set up yet. Ask an admin to add the Discord client secret.';

/** Starts a sign-in with Discord: the page the browser opens next. */
const startLink = writes(PERMISSIONS.teamView)
  .route({
    summary:
      "Start linking the member's Discord account: the Discord sign-in URL to open; valid for 10 minutes",
  })
  .input(z.object({}))
  .output(z.object({ url: z.string() }))
  .handler(async ({ context: { tx, member } }) => {
    const connection = await linkingConnection(tx);

    if (!connection) throw refused(NOT_SET_UP);

    const id = linkToken();

    await tx.delete(discordLinkStarts).where(lt(discordLinkStarts.expiresAt, new Date()));
    await tx.insert(discordLinkStarts).values({
      id,
      orgId: member.orgId,
      userId: member.userId,
      connectionId: connection.id,
      expiresAt: new Date(Date.now() + LINK_START_MS),
    });

    return {
      url: authorizeUrl({
        applicationId: connection.applicationId,
        redirectUri: connection.oauthRedirectUri,
        state: id,
      }),
    };
  });

const EXPIRED =
  'This Discord sign-in has expired or was started from another erxes account. Start again from your own account.';

/**
 * Links the Discord account a sign-in returned, for the member who started it. The token is the
 * one Discord's callback sent the browser back with, never the sign-in's state, which the member
 * who started it knows. The sign-in is used up either way, so it can't be tried again; this runs
 * its two steps in their own transactions.
 */
const confirmLink = writesThroughCore(PERMISSIONS.teamView)
  .route({
    summary:
      "Link the Discord account the member's own sign-in returned; refuses one started by someone else",
  })
  .input(z.object({ token: z.string().trim().min(1).max(100) }))
  .output(DiscordMember)
  .handler(async ({ input, context: { member } }) => {
    const [start] = await withOrg(member.orgId, (tx) =>
      tx
        .delete(discordLinkStarts)
        .where(eq(discordLinkStarts.resultTokenHash, linkTokenHash(input.token)))
        .returning(),
    );

    if (
      !start?.discordUserId ||
      !start.username ||
      start.userId !== member.userId ||
      start.expiresAt < new Date()
    ) {
      throw refused(EXPIRED);
    }

    const identity = {
      discordUserId: start.discordUserId,
      username: start.username,
      displayName: start.displayName,
      avatarUrl: start.avatarUrl,
    };

    return withOrg(member.orgId, async (tx) => {
      const [taken] = await tx
        .select({ id: discordMembers.id })
        .from(discordMembers)
        .where(
          and(
            eq(discordMembers.discordUserId, identity.discordUserId),
            ne(discordMembers.userId, member.userId),
          ),
        );

      if (taken) throw conflict('This Discord account is linked to another member already.');

      const [linked] = await tx
        .insert(discordMembers)
        .values({ ...identity, orgId: member.orgId, userId: member.userId })
        .onConflictDoUpdate({
          target: [discordMembers.orgId, discordMembers.userId],
          set: identity,
        })
        .returning(memberColumns);

      await liveSignal(tx, member.orgId, 'discord');

      return found(linked, 'Discord account');
    }).catch((error: unknown) => {
      if (uniqueViolation(error)) {
        throw conflict('This Discord account is linked to another member already.');
      }

      throw error;
    });
  });

/** Whether members can link, and the member's own account. */
const myAccount = reads(PERMISSIONS.teamView)
  .route({ summary: "Whether Discord account linking is on, and the member's linked account" })
  .input(z.object({}))
  .output(z.object({ linkingEnabled: z.boolean(), link: DiscordMember.nullable() }))
  .handler(async ({ context: { tx, member } }) => {
    const connection = await linkingConnection(tx);

    const [link] = await tx
      .select(memberColumns)
      .from(discordMembers)
      .where(eq(discordMembers.userId, member.userId));

    return { linkingEnabled: Boolean(connection), link: link ?? null };
  });

/** Unlinks the member's own account. */
const unlinkMine = writes(PERMISSIONS.teamView)
  .route({ summary: "Unlink the member's own Discord account" })
  .input(z.object({}))
  .output(z.object({ userId: z.string() }))
  .handler(async ({ context: { tx, member } }) => {
    await tx.delete(discordMembers).where(eq(discordMembers.userId, member.userId));
    await liveSignal(tx, member.orgId, 'discord');

    return { userId: member.userId };
  });

export const accountProcedures = { startLink, confirmLink, myAccount, unlinkMine };
