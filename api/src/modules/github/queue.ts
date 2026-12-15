import { enqueueJob } from '@erxes/plugin-sdk';
import { and, eq, inArray } from 'drizzle-orm';
import { JOBS } from '#/jobNames.ts';
import type { Tx } from '#/db/client.ts';
import { githubLinks, githubRepos } from '#/db/github.ts';
import { STATUS_TYPES, type tasks } from '#/db/schema.ts';

// What a task change asks of GitHub, queued in the change's own transaction: the job
// (`issues.ts`) runs once it commits, and core retries it until GitHub answers.

type Task = typeof tasks.$inferSelect;

/** The issue state a task's status asks for: done closes it, cancelled closes it as not planned. */
export const issueStateOf = (statusType: number) => {
  if (statusType === STATUS_TYPES.completed)
    return { state: 'closed', reason: 'completed' } as const;

  if (statusType === STATUS_TYPES.cancelled)
    return { state: 'closed', reason: 'not_planned' } as const;

  return { state: 'open', reason: null } as const;
};

/**
 * The status type a closed issue's reason means: not planned or a duplicate is cancelled, anything
 * else (completed, or no reason on issues closed before GitHub had them) is done.
 */
export const closedTypeOf = (reason: string | null | undefined) =>
  reason === 'not_planned' || reason === 'duplicate'
    ? STATUS_TYPES.cancelled
    : STATUS_TYPES.completed;

/** The issue's saved state and title already match the task. */
export const issueMatches = (
  link: { state: string; stateReason: string | null; title: string },
  task: Task,
) => {
  const want = issueStateOf(task.statusType);

  return (
    link.title === task.name &&
    link.state === want.state &&
    (want.state === 'open' || closedTypeOf(link.stateReason) === task.statusType)
  );
};

/** A new task in a team that opens issues: its issue is opened. */
export const queueIssueCreate = async (tx: Tx, task: Task) => {
  const [repo] = await tx
    .select({ id: githubRepos.id })
    .from(githubRepos)
    .where(and(eq(githubRepos.teamId, task.teamId), eq(githubRepos.createIssues, true)));

  if (!repo) return;

  await enqueueJob(tx, {
    orgId: task.orgId,
    name: JOBS.githubSync,
    payload: { taskId: task.id, create: true },
    dedupeKey: `${task.id}:create`,
  });
};

/**
 * Changed tasks whose issue no longer matches: each issue catches up. The key names the change, so
 * a change made while an earlier job runs still gets its own.
 */
export const queueIssueSync = async (tx: Tx, changed: Task[]) => {
  if (changed.length === 0) return;

  const links = await tx
    .select({
      taskId: githubLinks.taskId,
      state: githubLinks.state,
      stateReason: githubLinks.stateReason,
      title: githubLinks.title,
    })
    .from(githubLinks)
    .where(
      and(
        eq(githubLinks.kind, 'issue'),
        inArray(
          githubLinks.taskId,
          changed.map((task) => task.id),
        ),
      ),
    );

  const byId = new Map(changed.map((task) => [task.id, task]));

  const stale = links.flatMap((link) => {
    const task = byId.get(link.taskId ?? '');

    return task && !issueMatches(link, task) ? [task] : [];
  });

  await Promise.all(
    stale.map((task) =>
      enqueueJob(tx, {
        orgId: task.orgId,
        name: JOBS.githubSync,
        payload: { taskId: task.id, create: false },
        dedupeKey: `${task.id}:${task.updatedAt.getTime()}`,
      }),
    ),
  );
};
