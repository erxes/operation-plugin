import { call } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { type FakeIssue, tick } from '#/test/github.ts';
import { type GitHubWorld, githubWorld } from '#/test/githubFlow.ts';
import { as } from '#/test/helpers.ts';

let world: GitHubWorld;

beforeAll(async () => {
  world = await githubWorld();
});

afterAll(() => {
  world.server.close();
});

const repository = { id: 501, full_name: 'acme/web' };
const person = { login: 'octocat', type: 'User' };
const bot = { login: 'acme-operation[bot]', type: 'Bot' };

/** GitHub's `issues` webhook for `issue` as it is now. */
const issueEvent = (action: string, issue: FakeIssue, sender = person) => ({
  action,
  issue,
  repository,
  sender,
});

const DESCRIPTION = JSON.stringify([
  {
    id: 'a',
    type: 'paragraph',
    props: {},
    content: [
      { type: 'text', text: 'Sign-in takes ', styles: {} },
      { type: 'text', text: 'nine seconds', styles: { bold: true } },
    ],
    children: [],
  },
  {
    id: 'b',
    type: 'checkListItem',
    props: { checked: true },
    content: [{ type: 'text', text: 'Profile it', styles: {} }],
    children: [],
  },
]);

describe('GitHub issues to Operation', () => {
  it('bring a new issue in as a triage request, once however often GitHub sends it', async () => {
    const { orgId, admin, team } = await world.connected({ triageEnabled: true });

    const issue = world.github.openIssue(
      'acme/web',
      'Export fails on Safari',
      'Steps: open export',
    );

    await world.webhook(orgId, 'issues', issueEvent('opened', issue), { delivery: 'd-1' });
    await world.webhook(orgId, 'issues', issueEvent('opened', issue), { delivery: 'd-1' });
    await world.webhook(orgId, 'issues', issueEvent('opened', issue), { delivery: 'd-2' });
    await world.runJobs(orgId);

    const { items } = await call(router.triages.list, { teamId: team.id }, as(admin));

    expect(items).toMatchObject([
      { name: 'Export fails on Safari', description: '<p>Steps: open export</p>', createdBy: null },
    ]);

    const { links } = await call(
      router.github.triageLinks,
      { triageId: items[0]?.id ?? '' },
      as(admin),
    );

    expect(links).toMatchObject([{ kind: 'issue', number: issue.number, state: 'open' }]);

    // Accepted, the request is a task and keeps its issue.
    const task = await call(router.triages.accept, { id: items[0]?.id ?? '' }, as(admin));

    expect(
      (await call(router.github.taskLinks, { taskId: task.id }, as(admin))).links,
    ).toMatchObject([{ kind: 'issue', number: issue.number, taskId: task.id, triageId: null }]);
  });

  it("put a new issue in the team's backlog when the team doesn't take triage", async () => {
    const { orgId, admin, team } = await world.connected();
    const issue = world.github.openIssue('acme/web', 'Dark mode flickers');

    await world.webhook(orgId, 'issues', issueEvent('opened', issue));
    await world.runJobs(orgId);

    const { items } = await call(router.tasks.list, { teamId: team.id }, as(admin));

    expect(items).toMatchObject([{ name: 'Dark mode flickers', statusType: STATUS_TYPES.backlog }]);
  });

  it('leave issues alone in repositories whose team turned importing off', async () => {
    const { orgId, admin, team, repo } = await world.connected();

    await call(router.github.updateRepo, { id: repo.id, importIssues: false }, as(admin));
    await world.webhook(
      orgId,
      'issues',
      issueEvent('opened', world.github.openIssue('acme/web', 'Typo')),
    );
    await world.runJobs(orgId);

    expect((await call(router.tasks.list, { teamId: team.id }, as(admin))).items).toEqual([]);
  });
});

describe('a task and its issue, both ways', () => {
  it("opens an issue for the team's new task, closes it when the task is done", async () => {
    const { orgId, admin, team, repo } = await world.connected();

    await call(router.github.updateRepo, { id: repo.id, createIssues: true }, as(admin));

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Speed up sign-in', description: DESCRIPTION },
      as(admin),
    );

    await world.runJobs(orgId);

    const opened = world.github.calls.find(
      (sent) => sent.method === 'POST' && sent.body.title === 'Speed up sign-in',
    );

    expect(opened?.body.body).toContain('Sign-in takes **nine seconds**\n\n- [x] Profile it');
    expect(opened?.body.body).toContain(
      `[ENG-${task.number}](https://acme.erxes.io/operation/tasks/${task.id})`,
    );

    const [link] = (await call(router.github.taskLinks, { taskId: task.id }, as(admin))).links;
    const issue = world.github.issueOf('acme/web', link?.number ?? 0);

    expect(issue?.state).toBe('open');

    const [done] = await call(
      router.statuses.list,
      { teamId: team.id, type: STATUS_TYPES.completed },
      as(admin),
    );

    await call(
      router.tasks.update,
      { id: task.id, statusId: done?.id, name: 'Speed up sign-in on mobile' },
      as(admin),
    );
    await world.runJobs(orgId);

    expect(issue).toMatchObject({
      state: 'closed',
      state_reason: 'completed',
      title: 'Speed up sign-in on mobile',
    });

    // GitHub tells Operation what its own app did; the task already has it.
    if (issue) await world.webhook(orgId, 'issues', issueEvent('closed', issue, bot));
    await world.runJobs(orgId);

    expect(await call(router.tasks.get, { id: task.id }, as(admin))).toMatchObject({
      statusType: STATUS_TYPES.completed,
    });
  });

  it('moves the task when a person closes, reopens or renames its issue on GitHub', async () => {
    const { orgId, admin, team } = await world.connected();
    const issue = world.github.openIssue('acme/web', 'Search is slow');

    await world.webhook(orgId, 'issues', issueEvent('opened', issue));
    await world.runJobs(orgId);

    const [task] = (await call(router.tasks.list, { teamId: team.id }, as(admin))).items;

    const send = async (action: string, change: Partial<FakeIssue>) => {
      Object.assign(issue, change, { updated_at: tick() });
      await world.webhook(orgId, 'issues', issueEvent(action, issue));
      await world.runJobs(orgId);

      return call(router.tasks.get, { id: task?.id ?? '' }, as(admin));
    };

    expect(await send('closed', { state: 'closed', state_reason: 'not_planned' })).toMatchObject({
      statusType: STATUS_TYPES.cancelled,
    });
    expect(await send('reopened', { state: 'open', state_reason: 'reopened' })).toMatchObject({
      statusType: STATUS_TYPES.unstarted,
    });
    expect(await send('closed', { state: 'closed', state_reason: 'completed' })).toMatchObject({
      statusType: STATUS_TYPES.completed,
    });
    expect(await send('edited', { title: 'Search is slow on large teams' })).toMatchObject({
      name: 'Search is slow on large teams',
    });

    // The task's own change went back to nobody: GitHub had it first.
    expect(
      world.github.calls.filter(
        (sent) => sent.method === 'PATCH' && sent.path === `/repos/acme/web/issues/${issue.number}`,
      ),
    ).toEqual([]);
  });

  it('opens one on request, links one by address, and unlinks', async () => {
    const { admin, team, repo } = await world.connected();

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Audit log export' },
      as(admin),
    );

    const opened = await call(
      router.github.createIssue,
      { taskId: task.id, repoId: repo.id },
      as(admin),
    );

    expect(opened).toMatchObject({ kind: 'issue', repoFullName: 'acme/web', state: 'open' });
    await expect(
      call(router.github.createIssue, { taskId: task.id, repoId: repo.id }, as(admin)),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    const pull = await call(
      router.github.link,
      { taskId: task.id, url: 'https://github.com/acme/api/pull/7' },
      as(admin),
    );

    expect(pull).toMatchObject({
      kind: 'pull',
      number: 7,
      draft: true,
      branch: 'faster-sign-in',
      manual: true,
    });
    await expect(
      call(router.github.link, { taskId: task.id, url: 'https://example.com/nothing' }, as(admin)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      call(
        router.github.link,
        { taskId: task.id, url: 'https://github.com/other/repo/issues/1' },
        as(admin),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    await call(router.github.unlink, { id: pull.id }, as(admin));

    expect(
      (await call(router.github.taskLinks, { taskId: task.id }, as(admin))).links,
    ).toMatchObject([{ kind: 'issue' }]);
  });
});
