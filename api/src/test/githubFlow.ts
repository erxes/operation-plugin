import { randomUUID } from 'node:crypto';
import type { PluginMember } from '@erxes/plugin-sdk';
import { call } from '@orpc/server';
import { expect } from 'vite-plus/test';
import { router } from '#/router.ts';
import { type Api, runJobs, startApi } from './api.ts';
import { fakeGitHub, signature } from './github.ts';
import { as, memberOf, newOrg } from './helpers.ts';

// The GitHub tests' world: the API on a port, a fake core and a fake GitHub, and an organisation
// connected the way a member connects one.

/** A call GitHub makes at the organisation's address, as core forwards it. */
const publicCall = async (
  api: Api,
  orgId: string,
  request: { method: string; path: string; body?: string; headers?: Record<string, string> },
) =>
  fetch(`${api.base}/api/public/github/${request.path}`, {
    method: request.method,
    redirect: 'manual',
    headers: {
      authorization: `Bearer ${await api.core.publicCall(orgId, request.body ?? '')}`,
      ...(request.body && { 'content-type': 'application/json' }),
      ...request.headers,
    },
    body: request.body,
  });

/** A webhook signed with `secret` (the app's own by default). */
export const webhook = async (
  api: Api,
  orgId: string,
  delivery: { event: string; payload: Record<string, unknown>; secret?: string; id?: string },
) => {
  const body = JSON.stringify({ installation: { id: 77 }, ...delivery.payload });

  return publicCall(api, orgId, {
    method: 'POST',
    path: 'webhook',
    body,
    headers: {
      'x-github-event': delivery.event,
      'x-github-delivery': delivery.id ?? randomUUID(),
      'x-hub-signature-256': await signature(body, delivery.secret),
    },
  });
};

/** The organisation connects GitHub, and `teamId` works in `acme/web`. */
export const connectGitHub = async (
  api: Api,
  { orgId, admin, teamId }: { orgId: string; admin: PluginMember; teamId: string },
) => {
  const { url } = await call(router.github.connect, { origin: 'https://acme.erxes.io' }, as(admin));
  const state = new URL(url).searchParams.get('state') ?? '';
  const created = { method: 'GET', path: `created?code=abc&state=${state}` };
  const installed = { method: 'GET', path: 'installed?installation_id=77' };

  expect((await publicCall(api, orgId, created)).status).toBe(302);
  expect((await publicCall(api, orgId, installed)).status).toBe(302);

  const repo = await call(
    router.github.addRepo,
    {
      teamId,
      installationId: 77,
      repoId: 501,
      fullName: 'acme/web',
      importIssues: true,
      createIssues: false,
    },
    as(admin),
  );

  return { repo, state };
};

/** A new organisation with a team (`ENG`) connected to GitHub, working in `acme/web`. */
const connected = async (api: Api, team: { triageEnabled?: boolean }) => {
  const orgId = newOrg();
  const admin = memberOf(orgId, 'admin');

  const eng = await call(
    router.teams.create,
    { name: 'Engineering Next Generation', ...team },
    as(admin),
  );

  return {
    orgId,
    admin,
    team: eng,
    ...(await connectGitHub(api, { orgId, admin, teamId: eng.id })),
  };
};

export const githubWorld = async () => {
  const { server, api } = await startApi();
  const github = fakeGitHub();

  return {
    github,
    server,
    base: api.base,
    publicCall: (orgId: string, method: string, path: string) =>
      publicCall(api, orgId, { method, path }),
    webhook: (
      orgId: string,
      event: string,
      payload: Record<string, unknown>,
      options: { secret?: string; delivery?: string } = {},
    ) => webhook(api, orgId, { event, payload, secret: options.secret, id: options.delivery }),
    runJobs: (orgId: string, together = false) => runJobs(api, orgId, together),
    connected: (team: { triageEnabled?: boolean } = {}) => connected(api, team),
  };
};

export type GitHubWorld = Awaited<ReturnType<typeof githubWorld>>;
