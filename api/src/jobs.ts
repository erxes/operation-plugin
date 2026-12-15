import type { PluginJobDelivery } from '@erxes/core-contract';
import { JOBS } from '#/jobNames.ts';
import { checkOrgCycles } from '#/modules/cycles/job.ts';
import { cleanUp } from '#/modules/discord/cleanup.ts';
import { syncCommands } from '#/modules/discord/commands.ts';
import { postMergedPull } from '#/modules/discord/pullRequests.ts';
import { anchorThread, updateCustomer } from '#/modules/discord/customerUpdates.ts';
import { deliver } from '#/modules/discord/deliver.ts';
import { applyEvent } from '#/modules/github/events.ts';
import { syncIssue } from '#/modules/github/issues.ts';

/**
 * What each of the manifest's jobs does. Core POSTs a job to `/api/jobs/<name>` and retries until
 * it answers 2xx, so a run throws to retry and must be safe to repeat.
 */
const RUNS: Record<string, (job: PluginJobDelivery) => Promise<void>> = {
  [JOBS.cyclesCheck]: (job) => checkOrgCycles(job.orgId),
  [JOBS.githubEvent]: (job) => applyEvent(job.orgId, job.payload),
  [JOBS.githubSync]: (job) => syncIssue(job.orgId, job.payload),
  [JOBS.discordDeliver]: (job) => deliver(job.orgId, job.jobId, job.payload),
  [JOBS.discordAnchor]: (job) => anchorThread(job.orgId, job.payload),
  [JOBS.discordCustomer]: (job) => updateCustomer(job.orgId, job.jobId, job.payload),
  [JOBS.discordCommands]: (job) => syncCommands(job.orgId, job.payload),
  [JOBS.discordCleanup]: (job) => cleanUp(job.orgId, job.jobId, job.payload),
  [JOBS.discordPullRequest]: (job) => postMergedPull(job.orgId, job.jobId, job.payload),
};

export const runJob = async (job: PluginJobDelivery) => {
  const run = RUNS[job.name];

  if (!run) throw new Error(`No job ${job.name}`);

  await run(job);
};
