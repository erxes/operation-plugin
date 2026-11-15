import { createHash, randomBytes } from 'node:crypto';
import { verifyErxesAccessToken } from '@erxes/plugin-sdk';
import { z } from 'zod';
import { PLUGIN } from '#/config.ts';

/** Who the member is, and a refresh token so Operation keeps working after the hour. */
const SCOPE = 'openid profile email offline_access';

const TIMEOUT_MS = 10_000;

/** Core answered and said no: a wrong code or verifier, or a refresh token that is used, revoked or expired. */
export class OAuthRefused extends Error {}

/** A PKCE verifier and its S256 challenge. */
export const pkcePair = () => {
  const verifier = randomBytes(32).toString('base64url');

  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
};

const TokenAnswer = z
  .object({
    access_token: z.string().min(1),
    refresh_token: z.string().min(1),
    expires_in: z.number().int().positive(),
  })
  .transform((answer) => ({
    accessToken: answer.access_token,
    refreshToken: answer.refresh_token,
    expiresAt: new Date(Date.now() + answer.expires_in * 1000),
  }));

export type Tokens = z.infer<typeof TokenAnswer>;

const Refusal = z.object({ error: z.string(), error_description: z.string().optional() });

const Profile = z
  .object({
    name: z.string().nullish(),
    email: z.string().nullish(),
    picture: z.string().nullish(),
    organization: z.string().nullish(),
  })
  .transform((profile) => ({
    name: profile.name ?? null,
    email: profile.email ?? null,
    picture: profile.picture ?? null,
    organization: profile.organization ?? null,
  }));

export type Profile = z.infer<typeof Profile>;

const endpoint = (base: string, path: string) => `${base}/core/v1/oauth/${path}`;

/** A form post to core's token or revoke endpoint, as the public client `operation`. */
const post = async (coreUrl: string, path: string, form: Record<string, string>) => {
  const response = await fetch(endpoint(coreUrl, path), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: PLUGIN, ...form }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  const body: unknown = await response.json().catch(() => null);

  if (response.ok) return body;

  const refusal = Refusal.safeParse(body);

  if (refusal.success && response.status < 500) {
    throw new OAuthRefused(refusal.data.error_description ?? refusal.data.error);
  }

  throw new Error(`core answered ${response.status} on oauth/${path}`);
};

export type ErxesOAuth = ReturnType<typeof createErxesOAuth>;

/**
 * "Sign in with erxes" against core's `/core/v1/oauth/*`: authorization code
 * with PKCE (S256), Operation as the public client `operation`. Browsers go
 * to core at `browserCoreUrl`; codes and tokens go server to server at
 * `coreUrl`. The redirect is each organisation's own address, which core
 * matches against the manifest's `{subdomain}` template.
 */
export const createErxesOAuth = (options: { coreUrl: string; browserCoreUrl: string }) => {
  const tokens = async (form: Record<string, string>) =>
    TokenAnswer.parse(await post(options.coreUrl, 'token', form));

  return {
    authorizeUrl: (params: { state: string; challenge: string; redirectUri: string }) => {
      const url = new URL(endpoint(options.browserCoreUrl, 'authorize'));

      url.search = new URLSearchParams({
        client_id: PLUGIN,
        redirect_uri: params.redirectUri,
        response_type: 'code',
        scope: SCOPE,
        state: params.state,
        code_challenge: params.challenge,
        code_challenge_method: 'S256',
      }).toString();

      return url.toString();
    },
    exchange: (code: string, verifier: string, redirectUri: string) =>
      tokens({
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        redirect_uri: redirectUri,
      }),
    refresh: (refreshToken: string) =>
      tokens({ grant_type: 'refresh_token', refresh_token: refreshToken }),
    /** Ends the refresh token's family at core; always answers 200. */
    revoke: async (refreshToken: string) => {
      await post(options.coreUrl, 'revoke', { token: refreshToken });
    },
    profile: async (accessToken: string) => {
      const response = await fetch(endpoint(options.coreUrl, 'userinfo'), {
        headers: { authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });

      if (!response.ok) throw new Error(`core answered ${response.status} on oauth/userinfo`);

      return Profile.parse(await response.json());
    },
    /** The member the access token names, with their Operation permissions; throws if core didn't sign it for Operation. */
    verify: (accessToken: string) =>
      verifyErxesAccessToken(accessToken, { coreUrl: options.coreUrl, plugin: PLUGIN }),
  };
};
