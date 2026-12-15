// The plugin's background jobs: their names, and how core runs and retries each (the manifest's
// `jobs`). Core POSTs each to `/api/jobs/<name>`, which `src/jobs.ts` runs.

export const JOBS = {
  cyclesCheck: 'cycles.check',
  /** A webhook GitHub delivered (`modules/github/events.ts`). */
  githubEvent: 'github.event',
  /** A task's issue on GitHub catches up with the task (`modules/github/issues.ts`). */
  githubSync: 'github.sync',
  /** A record's card in one team channel on Discord catches up with an event (`modules/discord/deliver.ts`). */
  discordDeliver: 'discord.deliver',
  /** A report's confirmation in its customer channel becomes its thread (`modules/discord/customerUpdates.ts`). */
  discordAnchor: 'discord.anchor',
  /** A reported record's update, replied in its customer channel (`modules/discord/customerUpdates.ts`). */
  discordCustomer: 'discord.customer',
  /** A server's slash commands catch up with the current definitions (`modules/discord/commands.ts`). */
  discordCommands: 'discord.commands',
  /** Cards that go from team channels, and a deleted record's reply to its reporter (`modules/discord/cleanup.ts`). */
  discordCleanup: 'discord.cleanup',
  /** A merged pull request's message in one team channel (`modules/discord/pullRequests.ts`). */
  discordPullRequest: 'discord.pull_request',
} as const;

export const JOB_DEFINITIONS = [
  // Hourly, as the old plugin ran it: a team's day ends at its organisation's midnight, so
  // the next hour ends its past cycles and starts the due ones. Retries stop before the next run.
  { name: JOBS.cyclesCheck, cron: '0 * * * *', retry: { attempts: 3, delay: 60, maxDelay: 600 } },
  // GitHub's webhooks and the issue updates Operation sends back; both are safe to repeat.
  { name: JOBS.githubEvent, retry: { attempts: 6, delay: 10, maxDelay: 900 } },
  { name: JOBS.githubSync, retry: { attempts: 6, delay: 10, maxDelay: 900 } },
  // Discord's rate limits answer 429 and the job retries; posting again is safe.
  { name: JOBS.discordDeliver, retry: { attempts: 6, delay: 5, maxDelay: 600 } },
  { name: JOBS.discordCustomer, retry: { attempts: 6, delay: 5, maxDelay: 600 } },
  { name: JOBS.discordCleanup, retry: { attempts: 6, delay: 5, maxDelay: 600 } },
  { name: JOBS.discordPullRequest, retry: { attempts: 6, delay: 5, maxDelay: 600 } },
  // Discord creates the confirmation once the answer reaches it, and its token lasts 15 minutes.
  { name: JOBS.discordAnchor, retry: { attempts: 6, delay: 2, maxDelay: 60 } },
  { name: JOBS.discordCommands, retry: { attempts: 3, delay: 30, maxDelay: 600 } },
];
