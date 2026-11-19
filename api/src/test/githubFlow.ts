import { randomUUID } from 'node:crypto';
import { call } from '@orpc/server';
import { sql } from 'drizzle-orm';
import { expect } from 'vite-plus/test';
import { z } from 'zod';
import { withOrg } from '#/db/client.ts';
import { inOrder } from '#/lib/sequence.ts';
import { router } from '#/router.ts';
import { createApp } from '#/server.ts';
import { fakeGitHub, signature } from './github.ts';
import { as, memberOf, newOrg } from './helpers.ts';
import { fakeCore } from './session.ts';

// The GitHub tests' world: the API on a port, a fake core and a fake GitHub, and an organisation
// connected the way a member connects one.

type Core = Awaited<ReturnType<typeof fakeCore>>;

/** Where the API listens, and the fake core that signs what reaches it. */
type Api = { base: string; core: Core };

const Queued = z.object({ id: z.number(), name: z.string(), payload: z.unknown() });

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
const webhook = async (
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

/** Runs one queued job as core would: a POST to the plugin with core's token. */
const runJob = async (api: Api, orgId: string, job: z.infer<typeof Queued>) => {
  const delivery = await api.core.job(orgId, job.name, `job-${job.id}`, job.payload);

  const response = await fetch(`${api.base}/api/jobs/${job.name}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${delivery.token}`, 'content-type': 'application/json' },
    body: delivery.body,
  });

  expect(response.status, `${job.name} ${JSON.stringify(job.payload)}`).toBe(204);
};

/**
 * Runs what the organisation queued, as core would, until nothing is left. `together` runs each
 * round's jobs at once, as core's workers may.
 */
const runJobs = async (api: Api, orgId: string, together = false): Promise<void> => {
  const jobs = (
    await withOrg(orgId, (tx) =>
      tx.execute(sql`delete from test_core_jobs returning id, name, payload`),
    )
  ).rows.map((row) => Queued.parse(row));

  if (jobs.length === 0) return;

  if (together) await Promise.all(jobs.map((job) => runJob(api, orgId, job)));
  else await inOrder(jobs, (job) => runJob(api, orgId, job));

  return runJobs(api, orgId, together);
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

  const { url } = await call(router.github.connect, { origin: 'https://acme.erxes.io' }, as(admin));
  const state = new URL(url).searchParams.get('state') ?? '';
  const created = { method: 'GET', path: `created?code=abc&state=${state}` };
  const installed = { method: 'GET', path: 'installed?installation_id=77' };

  expect((await publicCall(api, orgId, created)).status).toBe(302);
  expect((await publicCall(api, orgId, installed)).status).toBe(302);

  const repo = await call(
    router.github.addRepo,
    {
      teamId: eng.id,
      installationId: 77,
      repoId: 501,
      fullName: 'acme/web',
      importIssues: true,
      createIssues: false,
    },
    as(admin),
  );

  return { orgId, admin, team: eng, repo, state };
};

export const githubWorld = async () => {
  const core = await fakeCore();
  const github = fakeGitHub();

  const server = await new Promise<ReturnType<ReturnType<typeof createApp>['listen']>>(
    (resolve) => {
      const listening = createApp().listen(0, () => resolve(listening));
    },
  );

  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('not listening on a port');

  const api = { base: `http://127.0.0.1:${address.port}`, core };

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
