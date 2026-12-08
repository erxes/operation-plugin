import { call } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { JOBS } from '#/jobNames.ts';
import { inOrder } from '#/lib/sequence.ts';
import { router } from '#/router.ts';
import { people } from '#/test/core.ts';
import { type DiscordWorld, discordWorld, GENERAL } from '#/test/discordFlow.ts';
import { fakeGitHub, tick } from '#/test/github.ts';
import { connectGitHub, webhook } from '#/test/githubFlow.ts';
import { as } from '#/test/helpers.ts';

let world: DiscordWorld;

beforeAll(async () => {
  world = await discordWorld();
  fakeGitHub();
  people.members.set('admin', 'Ada Admin');
});

afterAll(() => {
  world.server.close();
});

/** A merged pull request of `acme/web`, as GitHub's webhook sends it. */
const merged = (number: number, merged_at: string | null = tick()) => ({
  action: 'closed',
  pull_request: {
    number,
    title: 'Faster sign-in',
    body: '<!-- template -->\r\nCaches the session.\r\n\r\n\r\n![shot](https://img.example/a.png)',
    html_url: `https://github.com/acme/web/pull/${number}`,
    state: 'closed',
    draft: false,
    merged_at,
    updated_at: tick(),
    user: { login: 'octocat', html_url: 'https://github.com/octocat' },
    merged_by: { login: 'hubot' },
    head: { ref: 'faster-sign-in' },
    base: { ref: 'main' },
  },
  repository: { id: 501, full_name: 'acme/web' },
  sender: { login: 'hubot', type: 'User' },
});

/** A connected organisation whose team `Core` works in `acme/web`. */
const working = async () => {
  const org = await world.connected();

  await connectGitHub(world.api, { orgId: org.orgId, admin: org.admin, teamId: org.team.id });
  await world.runJobs(org.orgId);

  const deliver = async (number: number, mergedAt?: string | null) => {
    await webhook(world.api, org.orgId, {
      event: 'pull_request',
      payload: merged(number, mergedAt),
    });
    await world.runJobs(org.orgId);
  };

  return { ...org, deliver };
};

const newSince = (count: number) => world.discord.messagesIn(GENERAL).slice(count);

describe('a merged pull request', () => {
  it("posts one purple message to the team's channel, however often GitHub delivers it", async () => {
    const org = await working();
    const other = await world.connected();
    const before = world.discord.messagesIn(GENERAL).length;

    await org.deliver(42);
    await org.deliver(42);

    const posted = newSince(before);

    expect(posted).toHaveLength(1);
    expect(posted[0]?.body).toMatchObject({
      embeds: [
        {
          author: { name: 'Core · erxes Operation' },
          title: 'PR #42 · Faster sign-in',
          url: 'https://github.com/acme/web/pull/42',
          description: 'Caches the session.\n\n[shot](https://img.example/a.png)',
          color: 0x8b_5c_f6,
          fields: [
            { name: 'Repository', value: 'acme/web' },
            { name: 'Branch', value: '`faster-sign-in` → `main`' },
            { name: 'Author', value: '[octocat](https://github.com/octocat)' },
          ],
          footer: { text: '🔀 hubot merged the pull request' },
        },
      ],
      components: [
        { components: [{ label: 'GitHub PR #42', url: 'https://github.com/acme/web/pull/42' }] },
      ],
      allowed_mentions: { parse: [] },
    });
    expect(posted[0]?.body.content).toBeUndefined();
    expect(await world.takeJobs(other.orgId)).toEqual([]);
  });

  it('posts once when its job runs twice, and never edits it later', async () => {
    const org = await working();
    const before = world.discord.messagesIn(GENERAL).length;

    await webhook(world.api, org.orgId, { event: 'pull_request', payload: merged(7) });
    await world.runJobs(org.orgId);

    const [first] = newSince(before);

    await webhook(world.api, org.orgId, { event: 'pull_request', payload: merged(8) });

    const jobs = (await world.takeJobs(org.orgId)).filter((job) => job.name === JOBS.githubEvent);

    await inOrder(jobs, (job) => world.runJob(org.orgId, job));

    const announce = (await world.takeJobs(org.orgId)).filter(
      (job) => job.name === JOBS.discordPullRequest,
    );

    await inOrder([...announce, ...announce], (job) => world.runJob(org.orgId, job));

    expect(newSince(before)).toHaveLength(2);
    expect(world.discord.message(first?.id ?? '')?.body).toEqual(first?.body);
  });

  it('posts nothing for a pull request closed without merging, or a team not posting merges', async () => {
    const org = await working();
    const before = world.discord.messagesIn(GENERAL).length;

    await org.deliver(9, null);
    await call(
      router.discord.saveTeamChannel,
      {
        id: org.channel.id,
        teamId: org.team.id,
        connectionId: org.connection.id,
        channelId: GENERAL,
        events: ['taskAssigned'],
      },
      as(org.admin),
    );
    await org.deliver(10);

    expect(newSince(before)).toEqual([]);
  });

  it('starts with the channel mention when merges mention', async () => {
    const org = await working();

    await call(
      router.discord.saveTeamChannel,
      {
        id: org.channel.id,
        teamId: org.team.id,
        connectionId: org.connection.id,
        channelId: GENERAL,
        events: ['pullRequestMerged'],
        mention: 'everyone',
        mentionEvents: ['pullRequestMerged'],
      },
      as(org.admin),
    );

    const before = world.discord.messagesIn(GENERAL).length;

    await org.deliver(11);

    expect(newSince(before)[0]?.body).toMatchObject({
      content: '@everyone 🔀 PR #11 merged in acme/web',
      allowed_mentions: { parse: ['everyone'] },
    });
  });
});
