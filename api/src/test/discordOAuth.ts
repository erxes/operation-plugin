import { expect } from 'vite-plus/test';
import { config } from '#/config.ts';

// Discord's OAuth2 in the fake Discord: the application's client secret, members signing in on
// Discord's page, and the tokens Operation trades the code for, reads the account with and revokes.

/** The client secret of the fake bot's application (9001). */
export const CLIENT_SECRET = 'client-secret';

const SECRETS: Record<string, string> = { '9001': CLIENT_SECRET };

/** The Discord accounts members sign in as. */
export const DISCORD_USERS = {
  ada: { id: '7001', username: 'ada', global_name: 'Ada L', avatar: 'ava' },
  dev: { id: '7002', username: 'dev', global_name: null, avatar: null },
  mallory: { id: '7003', username: 'mallory', global_name: 'Mal', avatar: null },
};

export type FakeDiscordUser = (typeof DISCORD_USERS)[keyof typeof DISCORD_USERS];

export type OAuthStore = {
  codes: Map<string, { user: FakeDiscordUser; redirectUri: string }>;
  tokens: Map<string, FakeDiscordUser | null>;
  revoked: Set<string>;
  next: number;
};

export const oauthStore = (): OAuthStore => ({
  codes: new Map(),
  tokens: new Map(),
  revoked: new Set(),
  next: 0,
});

const json = (body: unknown, status = 200) => Response.json(body, { status });

/** The application a Basic header names, when its secret is right. */
const clientOf = (authorization: string) => {
  const [id = '', secret] = Buffer.from(authorization.replace(/^Basic /, ''), 'base64')
    .toString()
    .split(':');

  return SECRETS[id] !== undefined && SECRETS[id] === secret ? id : null;
};

const issue = (store: OAuthStore, user: FakeDiscordUser | null) => {
  store.next += 1;

  const token = `access-${store.next}`;

  store.tokens.set(token, user);

  return json({ access_token: token, token_type: 'Bearer', expires_in: 604_800 });
};

const token = (store: OAuthStore, form: URLSearchParams) => {
  if (form.get('grant_type') === 'client_credentials') return issue(store, null);

  const code = store.codes.get(form.get('code') ?? '');

  store.codes.delete(form.get('code') ?? '');

  if (form.get('grant_type') !== 'authorization_code' || !code) {
    return json({ error: 'invalid_grant', error_description: 'Invalid "code" in request.' }, 400);
  }

  if (code.redirectUri !== form.get('redirect_uri')) {
    return json({ error: 'invalid_grant', error_description: 'Invalid "redirect_uri".' }, 400);
  }

  return issue(store, code.user);
};

/** Answers Discord's OAuth2 calls; undefined for any other. */
export const oauthAnswer = async (store: OAuthStore, request: Request, path: string) => {
  const authorization = request.headers.get('authorization') ?? '';

  if (request.method === 'GET' && path === '/users/@me' && authorization.startsWith('Bearer ')) {
    const user = store.tokens.get(authorization.slice('Bearer '.length));

    return user && !store.revoked.has(authorization.slice('Bearer '.length))
      ? json(user)
      : json({ message: '401: Unauthorized', code: 0 }, 401);
  }

  if (request.method !== 'POST' || !path.startsWith('/oauth2/token')) return undefined;

  if (!clientOf(authorization)) return json({ error: 'invalid_client' }, 401);

  // Discord's token endpoints read only a form.
  if (request.headers.get('content-type') !== 'application/x-www-form-urlencoded') {
    return json({ error: 'invalid_request', error_description: 'Send a form' }, 400);
  }

  const form = new URLSearchParams(await request.text());

  if (path === '/oauth2/token/revoke') {
    store.revoked.add(form.get('token') ?? '');

    return json({});
  }

  return token(store, form);
};

/**
 * What a member's browser does on Discord's sign-in page: signs in as `user` and is sent back, or
 * cancels. Returns the address Discord sends the browser to.
 */
export const authorize = (store: OAuthStore, url: string, user: FakeDiscordUser | 'cancel') => {
  const page = new URL(url);

  expect(`${page.origin}${page.pathname}`).toBe(`${config.discordUrl}/oauth2/authorize`);
  expect(page.searchParams.get('scope')).toBe('identify');
  expect(SECRETS[page.searchParams.get('client_id') ?? '']).toBeDefined();

  const redirectUri = page.searchParams.get('redirect_uri') ?? '';
  const back = new URL(redirectUri);

  back.searchParams.set('state', page.searchParams.get('state') ?? '');

  if (user === 'cancel') {
    back.searchParams.set('error', 'access_denied');

    return back;
  }

  store.next += 1;

  const code = `code-${store.next}`;

  store.codes.set(code, { user, redirectUri });
  back.searchParams.set('code', code);

  return back;
};
