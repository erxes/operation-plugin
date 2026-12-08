import { sql } from 'drizzle-orm';
import { expect } from 'vite-plus/test';
import { z } from 'zod';
import { withOrg } from '#/db/client.ts';
import { inOrder } from '#/lib/sequence.ts';
import { createApp } from '#/server.ts';
import { fakeCore } from './session.ts';

// The API on a port with a fake core, and core's job runner: what the GitHub and Discord tests
// drive the plugin through.

type Core = Awaited<ReturnType<typeof fakeCore>>;

/** Where the API listens, and the fake core that signs what reaches it. */
export type Api = { base: string; core: Core };

const Queued = z.object({ id: z.number(), name: z.string(), payload: z.unknown() });

export type Queued = z.infer<typeof Queued>;

/** The API listening on a free port, with a fake core. */
export const startApi = async () => {
  const core = await fakeCore();

  const server = await new Promise<ReturnType<ReturnType<typeof createApp>['listen']>>(
    (resolve) => {
      const listening = createApp().listen(0, () => resolve(listening));
    },
  );

  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('not listening on a port');

  return { server, api: { base: `http://127.0.0.1:${address.port}`, core } };
};

/** Takes what the organisation queued off core's queue, oldest first. */
export const takeJobs = async (orgId: string) =>
  (
    await withOrg(orgId, (tx) =>
      tx.execute(sql`delete from test_core_jobs returning id, name, payload`),
    )
  ).rows
    .map((row) => Queued.parse(row))
    .toSorted((a, b) => a.id - b.id);

/** One attempt of a queued job as core makes it: a POST to the plugin with core's token. */
export const attemptJob = async (api: Api, orgId: string, job: Queued) => {
  const delivery = await api.core.job(orgId, job.name, `job-${job.id}`, job.payload);

  return fetch(`${api.base}/api/jobs/${job.name}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${delivery.token}`, 'content-type': 'application/json' },
    body: delivery.body,
  });
};

/** Runs one queued job, which must succeed. */
export const runJob = async (api: Api, orgId: string, job: Queued) => {
  const response = await attemptJob(api, orgId, job);

  expect(response.status, `${job.name} ${JSON.stringify(job.payload)}`).toBe(204);
};

/**
 * Runs what the organisation queued, as core would, until nothing is left. `together` runs each
 * round's jobs at once, as core's workers may.
 */
export const runJobs = async (api: Api, orgId: string, together = false): Promise<void> => {
  const jobs = await takeJobs(orgId);

  if (jobs.length === 0) return;

  if (together) await Promise.all(jobs.map((job) => runJob(api, orgId, job)));
  else await inOrder(jobs, (job) => runJob(api, orgId, job));

  return runJobs(api, orgId, together);
};
