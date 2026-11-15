import { type Request, type Response, Router } from 'express';
import { z } from 'zod';
import { randomSecret, type Sealer } from '#/seal.ts';
import { cookiesOf, sameOrigin, sessionCookie, siteOf } from './http.ts';
import { type ErxesOAuth, OAuthRefused, pkcePair } from './oauth.ts';
import { SESSION_COOKIE, SESSION_HOURS, type Sessions } from './sessions.ts';

/** The state, PKCE verifier and page to return to, sealed, for the ten minutes a sign-in takes. */
const SIGN_IN_COOKIE = '__Host-operation-erxes';
const SIGN_IN_MS = 10 * 60_000;

const Pending = z.object({ state: z.string(), verifier: z.string(), returnTo: z.string() });

const CallbackQuery = z.object({
  code: z.string().optional(),
  state: z.string().optional(),
  error: z.string().optional(),
});

/** Only a path inside standalone Operation, so a sign-in never forwards to another site. */
const pathOf = (value: unknown) =>
  typeof value === 'string' && /^\/(?![/\\])/.test(value) ? value.slice(0, 1000) : '/operation';

/** Why the sign-in didn't open Operation, on the app's page for it. */
type Refusal = 'cancelled' | 'expired' | 'failed' | 'other-organisation';

const refused = (res: Response, reason: Refusal) =>
  res.redirect(303, `/sign-in-refused?reason=${reason}`);

const callbackOf = (req: Request) => `${siteOf(req).origin}/auth/callback`;

interface Deps {
  oauth: ErxesOAuth;
  sealer: Sealer;
  sessions: Sessions;
}

/** Core's tokens for the code and the member they name; a member of another organisation is refused. */
const finish = async ({ oauth, sessions }: Deps, req: Request, res: Response, verifier: string) => {
  const code = CallbackQuery.parse(req.query).code ?? '';
  const tokens = await oauth.exchange(code, verifier, callbackOf(req));
  const signIn = await oauth.verify(tokens.accessToken);

  if (signIn.orgId !== siteOf(req).orgId) {
    await oauth.revoke(tokens.refreshToken).catch((error: unknown) => {
      req.log.warn({ err: error }, 'core did not revoke a refused sign-in');
    });

    return 'other-organisation' as const;
  }

  const session = await sessions.start(signIn, tokens, await oauth.profile(tokens.accessToken));

  res.cookie(SESSION_COOKIE, session, { ...sessionCookie, maxAge: SESSION_HOURS * 3_600_000 });

  return null;
};

/**
 * `/auth/erxes` and `/auth/callback`: "Sign in with erxes" for the
 * organisation's team members. `/auth/logout` ends the session here and
 * revokes it at core.
 */
export const authRoutes = (deps: Deps) => {
  const { oauth, sealer, sessions } = deps;
  const router = Router();
  const signInCookie = { ...sessionCookie, maxAge: SIGN_IN_MS };

  router.get('/erxes', (req, res) => {
    const { verifier, challenge } = pkcePair();
    const state = randomSecret();
    const returnTo = pathOf(req.query.returnTo);

    res.cookie(
      SIGN_IN_COOKIE,
      sealer.seal(new URLSearchParams({ state, verifier, returnTo }).toString()),
      signInCookie,
    );

    res
      .set('cache-control', 'no-store')
      .redirect(302, oauth.authorizeUrl({ state, challenge, redirectUri: callbackOf(req) }));
  });

  router.get('/callback', async (req, res) => {
    const opened = sealer.open(cookiesOf(req)[SIGN_IN_COOKIE] ?? '');

    const pending = opened
      ? Pending.safeParse(Object.fromEntries(new URLSearchParams(opened))).data
      : null;

    const query = CallbackQuery.safeParse(req.query).data;

    res.clearCookie(SIGN_IN_COOKIE, sessionCookie).set('referrer-policy', 'no-referrer');

    if (query?.error) return refused(res, 'cancelled');

    if (!pending || !query?.code || query.state !== pending.state) return refused(res, 'expired');

    try {
      const refusal = await finish(deps, req, res, pending.verifier);

      return refusal ? refused(res, refusal) : res.redirect(303, pending.returnTo);
    } catch (error) {
      req.log.warn({ err: error }, 'sign-in with erxes failed');

      return refused(res, error instanceof OAuthRefused ? 'expired' : 'failed');
    }
  });

  // A form post from Operation's own page: the session ends here, and at core too.
  router.post('/logout', sameOrigin, async (req, res) => {
    const refreshToken = await sessions.end(siteOf(req).orgId, cookiesOf(req)[SESSION_COOKIE]);

    res.clearCookie(SESSION_COOKIE, sessionCookie);

    if (refreshToken) {
      await oauth.revoke(refreshToken).catch((error: unknown) => {
        req.log.warn({ err: error }, 'core did not revoke the refresh token');
      });
    }

    res.redirect(303, '/signed-out');
  });

  return router;
};
