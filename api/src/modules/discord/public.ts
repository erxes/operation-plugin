import { and, asc, eq, isNull } from 'drizzle-orm';
import { withOrg } from '#/db/client.ts';
import { discordConnections, discordLinkStarts } from '#/db/discord.ts';
import { logger } from '#/logger.ts';
import { type Answer, type PublicRoutes, queryOf } from '#/modules/public.ts';
import { ACCOUNT_PATH, LINK_START_MS, linkToken, linkTokenHash } from './accounts.ts';
import { avatarUrl, describe } from './client.ts';
import { interactions } from './interactions.ts';
import { oauthClientOf } from './linking.ts';
import { exchangeCode, revokeToken, signedInUser } from './oauth.ts';
import { connectionColumns } from './store.ts';

// Discord sends a member back here after they sign in (`/discord/oauth`). Operation reads who they
// are, keeps it on the sign-in for them to confirm in erxes, and sends them on to their account
// page with a fresh one-time token to confirm it with; the state never goes back to the browser.
// Whatever happens, the member lands on that page with what to do next.

/** Why a sign-in did not come back with an account, as the account page reads it. */
type LinkError = 'expired' | 'cancelled' | 'not-set-up' | 'failed';

/** A state `startLink` makes: 24 random bytes in base64url. */
const STATE = /^[\w-]{32}$/;

const toAccountPage = (
  webOrigin: string,
  param: 'discordLink' | 'discordLinkError',
  value: string,
) => ({
  status: 302,
  location: `${webOrigin}${ACCOUNT_PATH}&${param}=${encodeURIComponent(value)}`,
});

/** The sign-in with its server's address and OAuth client, when it is still waiting for Discord. */
const startOf = (orgId: string, state: string) =>
  withOrg(orgId, async (tx) => {
    const [start] = await tx
      .select({
        id: discordLinkStarts.id,
        expiresAt: discordLinkStarts.expiresAt,
        returned: discordLinkStarts.discordUserId,
        connection: {
          ...connectionColumns,
          clientSecretSecretId: discordConnections.clientSecretSecretId,
        },
      })
      .from(discordLinkStarts)
      .innerJoin(discordConnections, eq(discordConnections.id, discordLinkStarts.connectionId))
      .where(eq(discordLinkStarts.id, state));

    return start;
  });

/** A sign-in that went nowhere: the member lands on the first server's address, if there is one. */
const lost = async (orgId: string): Promise<Answer> => {
  const [any] = await withOrg(orgId, (tx) =>
    tx
      .select({ webOrigin: discordConnections.webOrigin })
      .from(discordConnections)
      .orderBy(asc(discordConnections.createdAt))
      .limit(1),
  );

  if (any) return toAccountPage(any.webOrigin, 'discordLinkError', 'expired');

  return { status: 400, text: 'This Discord sign-in has expired. Start again from erxes.' };
};

const forget = (orgId: string, id: string) =>
  withOrg(orgId, (tx) => tx.delete(discordLinkStarts).where(eq(discordLinkStarts.id, id)));

type Start = NonNullable<Awaited<ReturnType<typeof startOf>>>;

/**
 * Reads the account with the code, revokes the token, and keeps the account on the sign-in, with the
 * hash of a fresh one-time token: the token to confirm it with, or undefined when it was taken.
 */
const returned = async (
  orgId: string,
  start: Start,
  code: string,
  clientSecretSecretId: string,
) => {
  const client = await oauthClientOf(orgId, {
    applicationId: start.connection.applicationId,
    clientSecretSecretId,
  });

  const accessToken = await exchangeCode(client, code, start.connection.oauthRedirectUri);
  const user = await signedInUser(accessToken);

  await revokeToken(client, accessToken).catch((error: unknown) => {
    logger.warn({ err: error, orgId }, 'could not revoke a Discord sign-in token');
  });

  const token = linkToken();

  const [kept] = await withOrg(orgId, (tx) =>
    tx
      .update(discordLinkStarts)
      .set({
        discordUserId: user.id,
        username: user.username,
        displayName: user.global_name ?? null,
        avatarUrl: avatarUrl(user),
        resultTokenHash: linkTokenHash(token),
        expiresAt: new Date(Date.now() + LINK_START_MS),
      })
      .where(and(eq(discordLinkStarts.id, start.id), isNull(discordLinkStarts.discordUserId)))
      .returning({ id: discordLinkStarts.id }),
  );

  return kept ? token : undefined;
};

/** `/discord/oauth?code&state` (or `error`): Discord sent the member back after they signed in. */
const oauthCallback = async (orgId: string, query: URLSearchParams): Promise<Answer> => {
  const state = query.get('state') ?? '';
  const start = STATE.test(state) ? await startOf(orgId, state) : undefined;

  if (!start) return lost(orgId);

  const back = (error: LinkError) =>
    toAccountPage(start.connection.webOrigin, 'discordLinkError', error);

  if (start.returned || start.expiresAt < new Date()) return back('expired');

  const code = query.get('code') ?? '';
  const error = query.get('error');

  if (error || !code) {
    await forget(orgId, start.id);

    return back(error && error !== 'access_denied' ? 'failed' : 'cancelled');
  }

  const { clientSecretSecretId, memberLinkingPaused } = start.connection;

  if (!clientSecretSecretId || memberLinkingPaused) {
    await forget(orgId, start.id);

    return back('not-set-up');
  }

  let token: string | undefined;

  try {
    token = await returned(orgId, start, code, clientSecretSecretId);
  } catch (failure) {
    logger.warn({ err: failure, orgId, reason: describe(failure) }, 'Discord sign-in failed');
    await forget(orgId, start.id);

    return back('failed');
  }

  if (!token) return back('expired');

  return toAccountPage(start.connection.webOrigin, 'discordLink', token);
};

/** What Discord calls at the organisation's address, by method and path under `/discord`. */
export const discordRoutes: PublicRoutes = {
  'GET oauth': (orgId, req) => oauthCallback(orgId, queryOf(req)),
  'POST interactions': interactions,
};
