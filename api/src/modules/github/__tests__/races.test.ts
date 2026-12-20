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

const issueEvent = (action: string, issue: FakeIssue) => ({
  action,
  issue,
  repository,
  sender: { login: 'octocat', type: 'User' },
});

describe('GitHub deliveries that race or arrive out of order', () => {
  it('import an issue once when two deliveries of it run at the same time', async () => {
    const { orgId, admin, team } = await world.connected({ triageEnabled: true });
    const issue = world.github.openIssue('acme/web', 'Login loops on Firefox');

    await world.webhook(orgId, 'issues', issueEvent('opened', issue), { delivery: 'race-a' });
    await world.webhook(orgId, 'issues', issueEvent('opened', issue), { delivery: 'race-b' });
    await world.runJobs(orgId, true);

    expect((await call(router.tasks.triage, { teamId: team.id }, as(admin))).items).toHaveLength(1);
  });

  it('follow a close delivered after the rename that came later, and a changed close reason', async () => {
    const { orgId, admin, team } = await world.connected();
    const issue = world.github.openIssue('acme/web', 'Export is slow');

    await world.webhook(orgId, 'issues', issueEvent('opened', issue));
    await world.runJobs(orgId);

    const [task] = (await call(router.tasks.list, { teamId: team.id }, as(admin))).items;
    const get = () => call(router.tasks.get, { id: task?.id ?? '' }, as(admin));

    // A person closed the issue, then renamed it; GitHub delivers the rename first.
    const closed: FakeIssue = {
      ...issue,
      state: 'closed',
      state_reason: 'completed',
      updated_at: tick(),
    };

    const renamed: FakeIssue = {
      ...closed,
      title: 'Export is slow for big teams',
      updated_at: tick(),
    };

    await world.webhook(orgId, 'issues', issueEvent('edited', renamed));
    await world.runJobs(orgId);
    await world.webhook(orgId, 'issues', issueEvent('closed', closed));
    await world.runJobs(orgId);

    expect(await get()).toMatchObject({
      statusType: STATUS_TYPES.completed,
      name: 'Export is slow for big teams',
    });

    // Then they call it not planned: the task is cancelled, and nothing goes back to GitHub.
    const notPlanned: FakeIssue = { ...renamed, state_reason: 'not_planned', updated_at: tick() };

    await world.webhook(orgId, 'issues', issueEvent('closed', notPlanned));
    await world.runJobs(orgId);

    expect(await get()).toMatchObject({ statusType: STATUS_TYPES.cancelled });
    expect(
      world.github.calls.filter(
        (sent) => sent.method === 'PATCH' && sent.path === `/repos/acme/web/issues/${issue.number}`,
      ),
    ).toEqual([]);
  });
});

describe('opening a task’s issue', () => {
  it('adopts the issue an earlier try opened instead of opening another', async () => {
    const { orgId, admin, team, repo } = await world.connected();

    await call(router.github.updateRepo, { id: repo.id, createIssues: true }, as(admin));

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Rotate the signing keys' },
      as(admin),
    );

    // GitHub made the issue on an earlier try, and its answer never reached Operation.
    const made = world.github.openIssue(
      'acme/web',
      'Rotate the signing keys',
      `Tracked in erxes Operation as [ENG-${task.number}](https://acme.erxes.io/operation/tasks/${task.id}).`,
    );

    await world.runJobs(orgId);

    expect(
      (await call(router.github.taskLinks, { taskId: task.id }, as(admin))).links,
    ).toMatchObject([{ kind: 'issue', number: made.number }]);
    expect(
      world.github.calls.filter(
        (sent) => sent.method === 'POST' && sent.body.title === 'Rotate the signing keys',
      ),
    ).toEqual([]);
  });

  it('keeps one issue when two members open it at once, closing the other as a duplicate', async () => {
    const { admin, team, repo } = await world.connected();

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Archive old cycles' },
      as(admin),
    );

    const results = await Promise.allSettled(
      [1, 2].map(() =>
        call(router.github.createIssue, { taskId: task.id, repoId: repo.id }, as(admin)),
      ),
    );

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((result) => result.status === 'rejected')?.reason).toMatchObject({
      code: 'CONFLICT',
    });

    const [link] = (await call(router.github.taskLinks, { taskId: task.id }, as(admin))).links;

    // However the two ran, one issue is open and linked; any other closed as its duplicate.
    const issues = world.github.issuesTitled('Archive old cycles');

    expect(issues.filter((issue) => issue.state === 'open')).toMatchObject([
      { number: link?.number },
    ]);
    expect(
      issues
        .filter((issue) => issue.number !== link?.number)
        .every((issue) => issue.state === 'closed' && issue.state_reason === 'duplicate'),
    ).toBe(true);
  });
});
