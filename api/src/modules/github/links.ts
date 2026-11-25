import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { githubInstallations, githubLinks, githubRepos } from '#/db/github.ts';
import { tasks, triages } from '#/db/schema.ts';
import { conflict, found, notFound, reads, refused, writes, writesThroughCore } from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';
import { type AppKeys, asInstallation, asMemberError, isGone, repoParams } from './client.ts';
import { openIssue } from './issues.ts';
import { addLinks, GitHubLink, linkColumns, type NewLink, requireApp } from './store.ts';

// A task's GitHub section: its issue and pull requests, opening an issue, and linking one by its
// address.

const Repo = z.object({ id: z.string(), fullName: z.string(), createIssues: z.boolean() });

const Links = z.object({
  /** False before the organisation connects GitHub. */
  connected: z.boolean(),
  links: z.array(GitHubLink),
  /** The team's repositories, where "Create issue" can open the task's issue. */
  repos: z.array(Repo),
});

const linksOf = async (tx: Tx, record: 'taskId' | 'triageId', id: string, teamId: string) => {
  const [installation] = await tx
    .select({ id: githubInstallations.installationId })
    .from(githubInstallations)
    .limit(1);

  return {
    connected: Boolean(installation),
    links: await tx
      .select(linkColumns)
      .from(githubLinks)
      .where(eq(githubLinks[record], id))
      .orderBy(asc(githubLinks.kind), desc(githubLinks.githubUpdatedAt)),
    repos: await tx
      .select({
        id: githubRepos.id,
        fullName: githubRepos.fullName,
        createIssues: githubRepos.createIssues,
      })
      .from(githubRepos)
      .where(eq(githubRepos.teamId, teamId))
      .orderBy(desc(githubRepos.createIssues), asc(githubRepos.fullName)),
  };
};

const taskLinks = reads(PERMISSIONS.taskView)
  .route({
    summary: "Get a task's GitHub issue and pull request links, its team's repos, and if connected",
  })
  .input(z.object({ taskId: Id }))
  .output(Links)
  .handler(async ({ input, context: { tx } }) => {
    const [task] = await tx
      .select({ teamId: tasks.teamId })
      .from(tasks)
      .where(eq(tasks.id, input.taskId));

    return linksOf(tx, 'taskId', input.taskId, found(task, 'task').teamId);
  });

const triageLinks = reads(PERMISSIONS.triageView)
  .route({
    summary: "Get a triage request's GitHub links, its team's repos, and if GitHub is connected",
  })
  .input(z.object({ triageId: Id }))
  .output(Links)
  .handler(async ({ input, context: { tx } }) => {
    const [triage] = await tx
      .select({ teamId: triages.teamId })
      .from(triages)
      .where(eq(triages.id, input.triageId));

    return linksOf(tx, 'triageId', input.triageId, found(triage, 'triage request').teamId);
  });

/** Opens the task's issue in one of its team's repositories, now. */
const createIssue = writesThroughCore(PERMISSIONS.taskUpdate)
  .route({
    summary: "Open (or adopt the earlier) GitHub issue for a task in its team's repo and link it",
  })
  .input(z.object({ taskId: Id, repoId: Id }))
  .output(GitHubLink)
  .handler(async ({ input, context: { member } }) => {
    const { app, repo } = await withOrg(member.orgId, async (tx) => {
      const [task] = await tx
        .select({ teamId: tasks.teamId })
        .from(tasks)
        .where(eq(tasks.id, input.taskId));

      const [linked] = await tx
        .select({ id: githubLinks.id })
        .from(githubLinks)
        .where(and(eq(githubLinks.taskId, input.taskId), eq(githubLinks.kind, 'issue')));

      const [teamRepo] = await tx
        .select()
        .from(githubRepos)
        .where(
          and(eq(githubRepos.id, input.repoId), eq(githubRepos.teamId, found(task, 'task').teamId)),
        );

      if (linked) throw conflict('The task has a GitHub issue already');

      return { app: await requireApp(tx), repo: found(teamRepo, "repository of the task's team") };
    });

    return openIssue(app, repo, input.taskId).catch((error: unknown) => {
      throw asMemberError(error, 'repository');
    });
  });

/** `https://github.com/acme/web/pull/42` as its repository, kind and number. */
const ADDRESS = /^https?:\/\/[^/]+\/([\w.-]+\/[\w.-]+)\/(issues|pull)\/(\d+)\/?(?:[?#].*)?$/;

const parseAddress = (url: string) => {
  const match = ADDRESS.exec(url.trim());

  if (!match) throw refused('Paste the address of a GitHub issue or pull request');

  return {
    fullName: match[1] ?? '',
    kind: match[2] === 'pull' ? ('pull' as const) : ('issue' as const),
    number: Number(match[3]),
  };
};

type Address = ReturnType<typeof parseAddress>;

type Fetched = Omit<NewLink, 'taskId' | 'manual'>;

/** The issue or pull request as one installation reads it; null when it can't reach it. */
const readWith = async (
  app: AppKeys,
  installationId: number,
  address: Address,
): Promise<Fetched | null> => {
  const github = asInstallation(app, installationId);
  const params = repoParams(address.fullName);
  const { data: repo } = await github.request('GET /repos/{owner}/{repo}', params);

  const item =
    address.kind === 'pull'
      ? (
          await github.request('GET /repos/{owner}/{repo}/pulls/{pull_number}', {
            ...params,
            pull_number: address.number,
          })
        ).data
      : (
          await github.request('GET /repos/{owner}/{repo}/issues/{issue_number}', {
            ...params,
            issue_number: address.number,
          })
        ).data;

  const merged = 'merged_at' in item && Boolean(item.merged_at);

  return {
    kind: address.kind,
    installationId,
    repoId: Number(repo.id),
    repoFullName: repo.full_name,
    number: item.number,
    url: item.html_url,
    title: item.title,
    state: merged ? 'merged' : item.state === 'closed' ? 'closed' : 'open',
    stateReason: 'state_reason' in item ? (item.state_reason ?? null) : null,
    draft: Boolean(item.draft),
    branch: 'head' in item ? item.head.ref : null,
    authorLogin: item.user?.login ?? null,
    authorAvatarUrl: item.user?.avatar_url ?? null,
    githubUpdatedAt: new Date(item.updated_at),
  };
};

/** The issue or pull request, read with the first installation that reaches it. */
const fetchLinked = async (
  app: AppKeys,
  installationIds: number[],
  address: Address,
): Promise<Fetched | null> => {
  const [first, ...rest] = installationIds;

  if (first === undefined) return null;

  const fetched = await readWith(app, first, address).catch((error: unknown) => {
    if (isGone(error)) return null;

    throw asMemberError(error, address.kind === 'pull' ? 'pull request' : 'issue');
  });

  return fetched ?? fetchLinked(app, rest, address);
};

/** Links an issue or pull request to the task by its address; it then stays until unlinked. */
const link = writesThroughCore(PERMISSIONS.taskUpdate)
  .route({
    summary: 'Link a GitHub issue or pull request to a task by its URL, read from GitHub; it stays',
  })
  .input(z.object({ taskId: Id, url: z.string().trim().max(500) }))
  .output(GitHubLink)
  .handler(async ({ input, context: { member } }) => {
    const address = parseAddress(input.url);

    const { app, installationIds } = await withOrg(member.orgId, async (tx) => {
      const [task] = await tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(eq(tasks.id, input.taskId));

      found(task, 'task');

      return {
        app: await requireApp(tx),
        installationIds: (await tx.select().from(githubInstallations)).map(
          (row) => row.installationId,
        ),
      };
    });

    const fetched = await fetchLinked(app, installationIds, address);

    if (!fetched) throw notFound('issue or pull request the GitHub app can reach');

    const [saved] = await withOrg(member.orgId, (tx) =>
      addLinks(tx, member.orgId, [{ ...fetched, taskId: input.taskId, manual: true }]),
    );

    if (!saved) throw conflict(`${input.url} is linked already`);

    return saved;
  });

const unlink = writes(PERMISSIONS.taskUpdate)
  .route({ summary: 'Remove a GitHub link from a task or triage request; GitHub is untouched' })
  .input(z.object({ id: Id }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const [removed] = await tx.delete(githubLinks).where(eq(githubLinks.id, input.id)).returning({
      id: githubLinks.id,
      taskId: githubLinks.taskId,
      triageId: githubLinks.triageId,
    });

    if (!removed) throw notFound('link');

    await liveSignal(tx, member.orgId, `github.${removed.taskId ?? removed.triageId}`);

    return { id: removed.id };
  });

export const linkProcedures = { taskLinks, triageLinks, createIssue, link, unlink };
