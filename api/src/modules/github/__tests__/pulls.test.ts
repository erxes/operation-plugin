import { call } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { tick } from '#/test/github.ts';
import { type GitHubWorld, githubWorld } from '#/test/githubFlow.ts';
import { as, eventsOf } from '#/test/helpers.ts';

let world: GitHubWorld;

beforeAll(async () => {
  world = await githubWorld();
});

afterAll(() => {
  world.server.close();
});

type Pull = {
  number: number;
  title: string;
  body: string | null;
  state: 'open' | 'closed';
  draft: boolean;
  merged_at: string | null;
  branch: string;
};

const pullEvent = (action: string, pull: Pull) => ({
  action,
  pull_request: {
    ...pull,
    html_url: `https://github.com/acme/web/pull/${pull.number}`,
    updated_at: tick(),
    user: { login: 'octocat', avatar_url: 'https://avatars.example/octocat' },
    head: { ref: pull.branch },
  },
  repository: { id: 501, full_name: 'acme/web' },
  sender: { login: 'octocat', type: 'User' },
});

/** A connected team with two tasks in Todo: ENG-1 and ENG-2. */
const twoTasks = async () => {
  const org = await world.connected();
  const { admin, team } = org;

  const first = await call(
    router.tasks.create,
    { teamId: team.id, name: 'Faster sign-in' },
    as(admin),
  );

  const second = await call(
    router.tasks.create,
    { teamId: team.id, name: 'Session metrics' },
    as(admin),
  );

  const send = async (action: string, pull: Pull) => {
    await world.webhook(org.orgId, 'pull_request', pullEvent(action, pull));
    await world.runJobs(org.orgId);
  };

  const state = async (id: string) => {
    const task = await call(router.tasks.get, { id }, as(admin));
    const { links } = await call(router.github.taskLinks, { taskId: id }, as(admin));

    return { statusType: task.statusType, links };
  };

  return { ...org, first, second, send, state };
};

describe('pull requests', () => {
  it('link the tasks they name, start them when opened and complete the ones they close', async () => {
    const { first, second, send, state, orgId } = await twoTasks();

    const pull: Pull = {
      number: 42,
      title: `ENG-${first.number} Faster sign-in`,
      body: `Measured with the new metrics.\n\nRefs ENG-${second.number}`,
      state: 'open',
      draft: false,
      merged_at: null,
      branch: `eng-${first.number}-faster-sign-in`,
    };

    await send('opened', pull);

    expect(await state(first.id)).toMatchObject({
      statusType: STATUS_TYPES.started,
      links: [{ kind: 'pull', number: 42, state: 'open', closes: true, branch: pull.branch }],
    });
    expect(await state(second.id)).toMatchObject({
      statusType: STATUS_TYPES.started,
      links: [{ kind: 'pull', number: 42, closes: false }],
    });
    expect(await eventsOf(orgId, 'operation.task.github_linked')).toHaveLength(2);

    await send('closed', { ...pull, state: 'closed', merged_at: tick() });

    expect(await state(first.id)).toMatchObject({
      statusType: STATUS_TYPES.completed,
      links: [{ state: 'merged' }],
    });
    // "Refs" only links: the task stays where it was.
    expect(await state(second.id)).toMatchObject({ statusType: STATUS_TYPES.started });
  });

  it('follow edits: a name taken out unlinks, a hand link stays, an older delivery changes nothing', async () => {
    const { first, second, send, state, admin, orgId } = await twoTasks();

    const pull: Pull = {
      number: 43,
      title: `Fixes ENG-${first.number}`,
      body: null,
      state: 'open',
      draft: true,
      merged_at: null,
      branch: 'cleanup',
    };

    await send('opened', pull);
    await call(
      router.github.link,
      { taskId: second.id, url: 'https://github.com/acme/web/pull/43' },
      as(admin),
    );
    await send('edited', { ...pull, title: 'Cleanup' });

    expect((await state(first.id)).links).toEqual([]);
    expect((await state(second.id)).links).toMatchObject([
      { number: 43, manual: true, title: 'Cleanup' },
    ]);

    // GitHub delivers out of order: an event older than the saved state is dropped.
    const stale = pullEvent('edited', { ...pull, title: 'Stale title' });

    stale.pull_request.updated_at = '2020-01-01T00:00:00Z';
    await world.webhook(orgId, 'pull_request', stale);
    await world.runJobs(orgId);

    expect((await state(second.id)).links).toMatchObject([{ title: 'Cleanup' }]);
  });

  it('drop an older delivery that names a task the pull request no longer names', async () => {
    const { first, send, state, orgId } = await twoTasks();

    const pull: Pull = {
      number: 46,
      title: `ENG-${first.number} Retry failed exports`,
      body: null,
      state: 'open',
      draft: false,
      merged_at: null,
      branch: 'retry-exports',
    };

    // The opened delivery is older than the edit that took the name out, and arrives after it.
    const opened = pullEvent('opened', pull);

    await send('edited', { ...pull, title: 'Retry failed exports' });
    await world.webhook(orgId, 'pull_request', opened);
    await world.runJobs(orgId);

    expect(await state(first.id)).toMatchObject({
      statusType: STATUS_TYPES.unstarted,
      links: [],
    });
  });

  it('show the latest review on the task', async () => {
    const { first, send, state, orgId } = await twoTasks();

    const pull: Pull = {
      number: 44,
      title: `ENG-${first.number}`,
      body: null,
      state: 'open',
      draft: false,
      merged_at: null,
      branch: 'review-me',
    };

    await send('opened', pull);

    const review = (action: string, reviewState: string) =>
      world.webhook(orgId, 'pull_request_review', {
        action,
        review: { state: reviewState },
        pull_request: { number: 44 },
        repository: { id: 501, full_name: 'acme/web' },
      });

    await review('submitted', 'changes_requested');
    await world.runJobs(orgId);
    expect((await state(first.id)).links).toMatchObject([{ review: 'changes_requested' }]);

    await review('submitted', 'commented');
    await review('submitted', 'approved');
    await world.runJobs(orgId);
    expect((await state(first.id)).links).toMatchObject([{ review: 'approved' }]);
  });

  it('leave tasks where they are when the organisation turned moving off', async () => {
    const { first, send, state, admin } = await twoTasks();

    await call(router.github.update, { movePullRequests: false }, as(admin));
    await send('opened', {
      number: 45,
      title: `ENG-${first.number}`,
      body: null,
      state: 'open',
      draft: false,
      merged_at: null,
      branch: 'x',
    });

    expect(await state(first.id)).toMatchObject({
      statusType: STATUS_TYPES.unstarted,
      links: [{ number: 45 }],
    });
  });
});
