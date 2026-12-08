import { z } from 'zod';
import { config } from '#/config.ts';
import { DiscordError, DiscordUser, discordRequest } from './client.ts';

// Discord's OAuth2 as the organisation's application: checking its client secret, and a member's
// sign-in that names their Discord account. Operation keeps no OAuth token: it reads the account
// and revokes the token at once.

/** The application's id and client secret, the OAuth client Discord knows. */
export type OAuthClient = { applicationId: string; clientSecret: string };

const basic = (client: OAuthClient) =>
  `Basic ${Buffer.from(`${client.applicationId}:${client.clientSecret}`).toString('base64')}`;

const Token = z.object({ access_token: z.string() });

/** Discord's sign-in page that asks the member to share who they are (`identify`). */
export const authorizeUrl = (client: {
  applicationId: string;
  redirectUri: string;
  state: string;
}) => {
  const url = new URL(`${config.discordUrl}/oauth2/authorize`);

  url.searchParams.set('client_id', client.applicationId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', client.redirectUri);
  url.searchParams.set('scope', 'identify');
  url.searchParams.set('state', client.state);

  return url.toString();
};

/** Discord refused the application's id or secret. */
export const isClientRefused = (error: unknown) =>
  error instanceof DiscordError && (error.status === 400 || error.status === 401);

/**
 * Checks the client secret with a client-credentials grant; Discord answers 401 for a wrong one.
 * The token it gives is revoked at once.
 */
export const checkClientSecret = async (client: OAuthClient) => {
  const token = await discordRequest(
    basic(client),
    'POST',
    '/oauth2/token',
    Token,
    new URLSearchParams({ grant_type: 'client_credentials', scope: 'identify' }),
  );

  await revokeToken(client, token.access_token);
};

/** Trades the sign-in's code for an access token. */
export const exchangeCode = async (client: OAuthClient, code: string, redirectUri: string) =>
  (
    await discordRequest(
      basic(client),
      'POST',
      '/oauth2/token',
      Token,
      new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri }),
    )
  ).access_token;

/** The account that signed in. */
export const signedInUser = (accessToken: string) =>
  discordRequest(`Bearer ${accessToken}`, 'GET', '/users/@me', DiscordUser);

export const revokeToken = (client: OAuthClient, accessToken: string) =>
  discordRequest(
    basic(client),
    'POST',
    '/oauth2/token/revoke',
    z.unknown(),
    new URLSearchParams({ token: accessToken, token_type_hint: 'access_token' }),
  );
