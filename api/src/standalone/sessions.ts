import type { ErxesSignIn } from '@erxes/plugin-sdk';
import { eq, lt, sql } from 'drizzle-orm';
import { type Tx, withOrg } from '#/db/client.ts';
import { webSessions } from '#/db/schema.ts';
import { randomSecret, type Sealer, sha256 } from '#/seal.ts';
import { CoreUnavailable } from './installed.ts';
import { type ErxesOAuth, OAuthRefused, type Profile, type Tokens } from './oauth.ts';

/**
 * A member's "Sign in with erxes" on standalone Operation. HttpOnly, Secure,
 * SameSite=Lax; `__Host-` keeps it on this organisation's exact address.
 * The value is a random secret.
 */
export const SESSION_COOKIE = '__Host-operation-session';

/** How long a sign-in lasts before the member signs in with erxes again. */
export const SESSION_HOURS = 12;

/** Refresh a minute before core's access token ends. */
const EARLY_MS = 60_000;

/** At most one "last seen" write a minute. */
const SEEN_MS = 60_000;

type Session = typeof webSessions.$inferSelect;

interface Deps {
  oauth: ErxesOAuth;
  sealer: Sealer;
}

const fresh = (session: Pick<Session, 'accessExpiresAt'>) =>
  session.accessExpiresAt.getTime() - EARLY_MS > Date.now();

const remove = (tx: Tx, id: string) => tx.delete(webSessions).where(eq(webSessions.id, id));

const sealed = (sealer: Sealer, tokens: Tokens) => ({
  accessToken: sealer.seal(tokens.accessToken),
  accessExpiresAt: tokens.expiresAt,
  refreshToken: sealer.seal(tokens.refreshToken),
});

/** Stores the session and returns its cookie's value; drops the organisation's ended ones. */
const start = async ({ sealer }: Deps, signIn: ErxesSignIn, tokens: Tokens, profile: Profile) => {
  const secret = randomSecret();

  await withOrg(signIn.orgId, async (tx) => {
    await tx.delete(webSessions).where(lt(webSessions.expiresAt, sql`now()`));
    await tx.insert(webSessions).values({
      orgId: signIn.orgId,
      userId: signIn.userId,
      tokenHash: sha256(secret),
      ...sealed(sealer, tokens),
      ...profile,
      expiresAt: new Date(Date.now() + SESSION_HOURS * 3_600_000),
    });
  });

  return secret;
};

/**
 * A new access token for the session, one request at a time: the row is
 * locked, so a second request waits and uses the first one's token rather
 * than send core a refresh token that is already spent (core would end the
 * family). Null when core refused: the session is gone.
 */
const refreshed = ({ oauth, sealer }: Deps, session: Session) =>
  withOrg(session.orgId, async (tx) => {
    const [current] = await tx
      .select()
      .from(webSessions)
      .where(eq(webSessions.id, session.id))
      .for('update');

    if (!current) return null;

    if (fresh(current)) return current;

    const refreshToken = sealer.open(current.refreshToken);

    const tokens = refreshToken
      ? await oauth.refresh(refreshToken).catch((error: unknown) => {
          if (error instanceof OAuthRefused) return null;

          throw new CoreUnavailable('core could not refresh the session', { cause: error });
        })
      : null;

    if (!tokens) {
      await remove(tx, current.id);

      return null;
    }

    const [updated] = await tx
      .update(webSessions)
      .set(sealed(sealer, tokens))
      .where(eq(webSessions.id, current.id))
      .returning();

    return updated ?? null;
  });

/** A live session in the organisation, refreshed first when its access token has run out. */
const live = async (deps: Deps, orgId: string, cookie: string | undefined) => {
  if (!cookie) return null;

  const [found] = await withOrg(orgId, (tx) =>
    tx
      .select()
      .from(webSessions)
      .where(eq(webSessions.tokenHash, sha256(cookie)))
      .limit(1),
  );

  if (!found) return null;

  if (found.expiresAt.getTime() > Date.now()) return fresh(found) ? found : refreshed(deps, found);

  await withOrg(found.orgId, (tx) => remove(tx, found.id));

  return null;
};

/**
 * The session behind a cookie with the member its access token names. Null
 * without a live session; throws CoreUnavailable when core can't be reached.
 */
const resolve = async (deps: Deps, orgId: string, cookie: string | undefined) => {
  const session = await live(deps, orgId, cookie);
  const accessToken = session && deps.sealer.open(session.accessToken);

  if (!session || !accessToken) return null;

  const signIn = await deps.oauth.verify(accessToken).catch((error: unknown) => {
    throw new CoreUnavailable('could not check the access token', { cause: error });
  });

  if (signIn.orgId !== session.orgId || signIn.userId !== session.userId) {
    await withOrg(session.orgId, (tx) => remove(tx, session.id));

    return null;
  }

  if (Date.now() - session.lastSeenAt.getTime() > SEEN_MS) {
    await withOrg(session.orgId, (tx) =>
      tx
        .update(webSessions)
        .set({ lastSeenAt: sql`now()` })
        .where(eq(webSessions.id, session.id)),
    );
  }

  return { session, signIn };
};

/** Deletes the session and returns core's refresh token, to revoke it there too. */
const end = async ({ sealer }: Deps, orgId: string, cookie: string | undefined) => {
  if (!cookie) return null;

  const [removed] = await withOrg(orgId, (tx) =>
    tx
      .delete(webSessions)
      .where(eq(webSessions.tokenHash, sha256(cookie)))
      .returning({ refreshToken: webSessions.refreshToken }),
  );

  return removed ? sealer.open(removed.refreshToken) : null;
};

export type Sessions = ReturnType<typeof createSessions>;

/** Sign-ins with erxes, holding core's tokens on the server only. */
export const createSessions = (deps: Deps) => ({
  start: (signIn: ErxesSignIn, tokens: Tokens, profile: Profile) =>
    start(deps, signIn, tokens, profile),
  resolve: (orgId: string, cookie: string | undefined) => resolve(deps, orgId, cookie),
  end: (orgId: string, cookie: string | undefined) => end(deps, orgId, cookie),
});
