import type { PluginJobDelivery } from '@erxes/core-contract';
import { JOBS } from '#/core.ts';
import { checkOrgCycles } from '#/modules/cycles/job.ts';
import { applyEvent } from '#/modules/github/events.ts';
import { syncIssue } from '#/modules/github/issues.ts';
import { remindUpdates } from '#/modules/projects/updates.ts';
import { autoArchive } from '#/modules/tasks/archive.ts';
import { remindDue } from '#/modules/tasks/due.ts';
import { makeRepeats } from '#/modules/tasks/repeat.ts';

/**
 * What each of the manifest's jobs does. Core POSTs a job to `/api/jobs/<name>` and retries until
 * it answers 2xx, so a run throws to retry and must be safe to repeat.
 */
const RUNS: Record<string, (job: PluginJobDelivery) => Promise<void>> = {
  [JOBS.cyclesCheck]: (job) => checkOrgCycles(job.orgId),
  [JOBS.githubEvent]: (job) => applyEvent(job.orgId, job.payload),
  [JOBS.githubSync]: (job) => syncIssue(job.orgId, job.payload),
  [JOBS.tasksArchive]: (job) => autoArchive(job.orgId),
  [JOBS.tasksRepeat]: async (job) => {
    await makeRepeats(job.orgId);
  },
  [JOBS.tasksRemindDue]: async (job) => {
    await remindDue(job.orgId);
  },
  [JOBS.projectUpdatesRemind]: async (job) => {
    await remindUpdates(job.orgId);
  },
};

export const runJob = async (job: PluginJobDelivery) => {
  const run = RUNS[job.name];

  if (!run) throw new Error(`No job ${job.name}`);

  await run(job);
};
