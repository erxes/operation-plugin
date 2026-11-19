import { ORPCError } from '@orpc/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { githubLinks, githubRepos } from '#/db/github.ts';
import { tasks, teams } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { conflict, notFound } from '#/orpc.ts';
import { taskLink } from '#/modules/tasks/events.ts';
import { teamKey } from '#/modules/teams/service.ts';
import { asInstallation, isGone, repoParams } from './client.ts';
import { descriptionMarkdown } from './markdown.ts';
import { issueMatches, issueStateOf } from './queue.ts';
import { addLinks, type App, getApp } from './store.ts';

// Tasks to GitHub: a task's own issue opened from it, and kept in step with it as it changes.

type Task = typeof tasks.$inferSelect;

type Repo = typeof githubRepos.$inferSelect;

/** The issue's text: the description, then the way back to the task in erxes. */
const issueBody = (app: App, task: Task, key: string) => {
  const text = descriptionMarkdown(task.description);
  const back = `Tracked in erxes Operation as [${key}-${task.number}](${app.webOrigin}${taskLink(task.id)}).`;

  return text ? `${text}\n\n---\n${back}` : back;
};

const taskWithKey = async (orgId: string, taskId: string) => {
  const [row] = await withOrg(orgId, (tx) =>
    tx
      .select({ task: tasks, teamName: teams.name })
      .from(tasks)
      .innerJoin(teams, eq(teams.id, tasks.teamId))
      .where(eq(tasks.id, taskId)),
  );

  return row ? { task: row.task, key: teamKey(row.teamName) } : null;
};

/**
 * An issue the app opened for the task before, found by its link back to the task: a retry after
 * GitHub made the issue but before Operation saved it adopts that one instead of opening another.
 */
const openedBefore = async (app: App, repo: Repo, task: Task) => {
  const { data } = await asInstallation(app, repo.installationId).request(
    'GET /repos/{owner}/{repo}/issues',
    {
      ...repoParams(repo.fullName),
      creator: `${app.slug}[bot]`,
      state: 'all',
      since: task.createdAt.toISOString(),
      per_page: 100,
    },
  );

  const back = `${taskLink(task.id)})`;

  return data.find((issue) => !issue.pull_request && issue.body?.includes(back)) ?? null;
};

/** Opens the task's issue, or adopts the one it opened before; a done task's issue closes. */
const issueFor = async (app: App, repo: Repo, task: Task, key: string) => {
  const github = asInstallation(app, repo.installationId);
  const want = issueStateOf(task.statusType);
  const before = await openedBefore(app, repo, task);

  const issue =
    before ??
    (
      await github.request('POST /repos/{owner}/{repo}/issues', {
        ...repoParams(repo.fullName),
        title: task.name,
        body: issueBody(app, task, key),
      })
    ).data;

  // A task done before its issue existed closes it straight away.
  const closed =
    want.state === 'closed' && issue.state !== 'closed'
      ? (
          await github.request('PATCH /repos/{owner}/{repo}/issues/{issue_number}', {
            ...repoParams(repo.fullName),
            issue_number: issue.number,
            state: 'closed',
            state_reason: want.reason,
          })
        ).data
      : issue;

  return { issue: closed, adopted: Boolean(before) };
};

/**
 * Opens the task's issue in `repo` and links it. A task has one issue: if another member or job
 * gave it one meanwhile, that one stays, the one opened here closes as its duplicate, and this
 * answers a conflict.
 */
export const openIssue = async (app: App, repo: Repo, taskId: string) => {
  const found = await taskWithKey(app.orgId, taskId);

  if (!found) throw notFound('task');

  const { issue, adopted } = await issueFor(app, repo, found.task, found.key);

  const [link] = await withOrg(app.orgId, (tx) =>
    addLinks(tx, app.orgId, [
      {
        taskId,
        kind: 'issue',
        installationId: repo.installationId,
        repoId: repo.repoId,
        repoFullName: repo.fullName,
        number: issue.number,
        url: issue.html_url,
        title: issue.title,
        state: issue.state === 'closed' ? 'closed' : 'open',
        stateReason: issue.state_reason ?? null,
        authorLogin: issue.user?.login ?? null,
        authorAvatarUrl: issue.user?.avatar_url ?? null,
        githubUpdatedAt: new Date(issue.updated_at),
      },
    ]),
  );

  if (link) return link;

  if (!adopted) {
    await asInstallation(app, repo.installationId).request(
      'PATCH /repos/{owner}/{repo}/issues/{issue_number}',
      {
        ...repoParams(repo.fullName),
        issue_number: issue.number,
        state: 'closed',
        state_reason: 'duplicate',
      },
    );
  }

  throw conflict('The task has a GitHub issue already');
};

/** The task's issue on GitHub takes its title and state. */
const updateIssue = async (app: App, task: Task, link: typeof githubLinks.$inferSelect) => {
  const want = issueStateOf(task.statusType);

  const { data: issue } = await asInstallation(app, link.installationId).request(
    'PATCH /repos/{owner}/{repo}/issues/{issue_number}',
    {
      ...repoParams(link.repoFullName),
      issue_number: link.number,
      title: task.name,
      state: want.state,
      ...(want.reason && { state_reason: want.reason }),
    },
  );

  await withOrg(app.orgId, async (tx) => {
    await tx
      .update(githubLinks)
      .set({
        title: issue.title,
        state: issue.state === 'closed' ? 'closed' : 'open',
        stateReason: issue.state_reason ?? null,
        githubUpdatedAt: new Date(issue.updated_at),
      })
      .where(eq(githubLinks.id, link.id));
    await liveSignal(tx, app.orgId, `github.${task.id}`);
  });
};

const SyncPayload = z.object({ taskId: z.string(), create: z.boolean() });

/** What the task needs of GitHub now, read at run time: a retry or a repeat sends the latest. */
const stateOf = (orgId: string, taskId: string) =>
  withOrg(orgId, async (tx) => {
    const app = await getApp(tx);
    const [task] = await tx.select().from(tasks).where(eq(tasks.id, taskId));

    const [link] = await tx
      .select()
      .from(githubLinks)
      .where(and(eq(githubLinks.taskId, taskId), eq(githubLinks.kind, 'issue')));

    const [repo] = task
      ? await tx
          .select()
          .from(githubRepos)
          .where(and(eq(githubRepos.teamId, task.teamId), eq(githubRepos.createIssues, true)))
      : [];

    return { app, task, link, repo };
  });

/**
 * The `github.sync` job: the task's issue catches up with the task, or with `create` the task's
 * team opens it one. Anything GitHub no longer has (the repository, the installation) ends it.
 */
export const syncIssue = async (orgId: string, payload: unknown) => {
  const { taskId, create } = SyncPayload.parse(payload);
  const { app, task, link, repo } = await stateOf(orgId, taskId);

  if (!app || !task) return;

  try {
    if (link) {
      if (!issueMatches(link, task)) await updateIssue(app, task, link);
    } else if (create && repo) {
      await openIssue(app, repo, taskId);
    }
  } catch (error) {
    // A member opened the task's issue while this job ran: the task has one, as it should.
    if (error instanceof ORPCError && error.code === 'CONFLICT') return;

    if (!isGone(error)) throw error;

    logger.warn({ err: error, orgId, taskId }, 'GitHub no longer has the issue or repository');
  }
};
