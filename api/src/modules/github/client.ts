import { createAppAuth } from '@octokit/auth-app';
import { Octokit } from '@octokit/core';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { config } from '#/config.ts';

// GitHub's REST API as the organisation's own app. Each call builds its client: the app's keys
// live in the database, per organisation.

const GitHub = Octokit.defaults({ baseUrl: config.githubApiUrl, userAgent: 'erxes-operation' });

/** What signs as the app: its id and private key. */
export type AppKeys = { appId: number; privateKey: string };

/** GitHub without a key: only turning a manifest into an app needs none. */
export const anonymous = () => new GitHub();

/** GitHub as the app itself (a JWT): its installations. */
export const asApp = (app: AppKeys) =>
  new GitHub({
    authStrategy: createAppAuth,
    auth: { appId: app.appId, privateKey: app.privateKey },
  });

/** GitHub as one installation of the app: the repositories, issues and pull requests it chose. */
export const asInstallation = (app: AppKeys, installationId: number) =>
  new GitHub({
    authStrategy: createAppAuth,
    auth: { appId: app.appId, privateKey: app.privateKey, installationId },
  });

const Failure = z.object({ status: z.number() });

/** GitHub's HTTP status for a failed call, or null for any other error. */
const statusOf = (error: unknown) => Failure.safeParse(error).data?.status ?? null;

/**
 * GitHub has no such thing for this app: the app or installation was removed (401), or the
 * issue, pull request or repository is gone or out of the installation's reach (404, 410).
 * Retrying can't help; a rate limit (403, 429) or an outage can.
 */
export const isGone = (error: unknown) => {
  const status = statusOf(error);

  return status === 401 || status === 404 || status === 410;
};

/**
 * A failed GitHub call, as a member's procedure answers it: what GitHub hides or lost is 404,
 * a removed app asks to reconnect, GitHub's limits ask to wait. Anything else stays a 500.
 */
export const asMemberError = (error: unknown, what: string) => {
  const status = statusOf(error);

  if (status === 404 || status === 410) {
    return new ORPCError('NOT_FOUND', {
      message: `GitHub has no such ${what}, or the app can't reach it`,
    });
  }

  if (status === 401) {
    return new ORPCError('BAD_REQUEST', {
      message: 'GitHub refused the app: connect GitHub again',
    });
  }

  if (status === 403 || status === 429) {
    return new ORPCError('TOO_MANY_REQUESTS', {
      message: 'GitHub asks to wait: try again in a minute',
    });
  }

  if (status === 422) {
    return new ORPCError('BAD_REQUEST', { message: `GitHub refused the ${what}` });
  }

  return error;
};

/** `owner/repo` as the two path parameters GitHub's routes take. */
export const repoParams = (fullName: string) => {
  const [owner = '', repo = ''] = fullName.split('/');

  return { owner, repo };
};
