import type { PluginJobDelivery } from '@erxes/core-contract';
import { JOBS } from '#/core.ts';
import { checkOrgCycles } from '#/modules/cycles/job.ts';

/**
 * What each of the manifest's jobs does. Core POSTs a job to `/api/jobs/<name>` and retries until
 * it answers 2xx, so a run throws to retry and must be safe to repeat.
 */
const RUNS: Record<string, (job: PluginJobDelivery) => Promise<void>> = {
  [JOBS.cyclesCheck]: (job) => checkOrgCycles(job.orgId),
};

export const runJob = async (job: PluginJobDelivery) => {
  const run = RUNS[job.name];

  if (!run) throw new Error(`No job ${job.name}`);

  await run(job);
};
