import { call } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { DISCORD_EVENTS } from '#/db/discord.ts';
import { JOBS } from '#/jobNames.ts';
import { inOrder } from '#/lib/sequence.ts';
import { router } from '#/router.ts';
import { people } from '#/test/core.ts';
import { type DiscordWorld, discordWorld, GENERAL } from '#/test/discordFlow.ts';
import { as } from '#/test/helpers.ts';

// What a team channel's delivery does when Discord refuses, fails or does not answer: what it
// retries, what it keeps as the channel's error, and what it never posts twice.

let world: DiscordWorld;

beforeAll(async () => {
  world = await discordWorld();
  people.members.set('admin', 'Ada Admin');
});

afterAll(() => {
  world.server.close();
});

type Org = Awaited<ReturnType<DiscordWorld['connected']>>;

const POSTS = /^\/channels\/201\/messages$/;

/** One posted message, to edit or delete. */
const MESSAGE = /^\/channels\/201\/messages\/\d+$/;

const discordJobs = (orgId: string) => world.takeDeliveries(orgId);

/** Why the team's channel last failed, or null. */
const lastErrorOf = async ({ admin, team }: Org) =>
  (await call(router.discord.teamChannels, { teamId: team.id }, as(admin)))[0]?.lastError;

/** A new request's delivery job, not run yet. */
const deliveryOf = async (org: Org, name: string) => {
  await call(router.triages.create, { teamId: org.team.id, name }, as(org.admin));

  const [job] = await discordJobs(org.orgId);

  if (!job) throw new Error('No Discord job queued');

  return job;
};

/** A connected organisation with a request whose card is posted. */
const withCard = async () => {
  const org = await world.connected();

  const triage = await call(
    router.triages.create,
    { teamId: org.team.id, name: 'Login broken' },
    as(org.admin),
  );

  await world.runJobs(org.orgId);

  return { ...org, triage };
};

describe('when Discord refuses', () => {
  it('keeps why on the channel when the bot lost access, without retrying', async () => {
    const { orgId, admin, team } = await world.connected();

    world.discord.fail('POST', POSTS, 403, 50_001);
    await call(router.triages.create, { teamId: team.id, name: 'Hidden' }, as(admin));
    await world.runJobs(orgId);

    expect(await call(router.discord.teamChannels, { teamId: team.id }, as(admin))).toMatchObject([
      { lastError: "The bot can't post in this channel. Check its permissions in Discord." },
    ]);
  });

  it('breaks the connection on a refused token, and posts nothing more', async () => {
    const { orgId, admin, team } = await world.connected();
    const before = world.discord.messagesIn(GENERAL).length;

    world.discord.fail('POST', POSTS, 401);
    await call(router.triages.create, { teamId: team.id, name: 'One' }, as(admin));
    await world.runJobs(orgId);
    await call(router.triages.create, { teamId: team.id, name: 'Two' }, as(admin));
    await world.runJobs(orgId);

    expect(await call(router.discord.connections, {}, as(admin))).toMatchObject([
      { status: 'broken', statusReason: 'Discord refused the bot token. Update the token.' },
    ]);
    expect(world.discord.messagesIn(GENERAL).length).toBe(before);
  });

  it('asks core to retry when Discord rate limits, then posts once', async () => {
    const org = await world.connected();
    const before = world.discord.messagesIn(GENERAL).length;

    world.discord.fail('POST', POSTS, 429);

    const job = await deliveryOf(org, 'Later');

    expect((await world.attemptJob(org.orgId, job)).status).toBe(500);
    expect(await lastErrorOf(org)).toBe('Discord asks to wait. Try again in a few seconds.');
    expect((await world.attemptJob(org.orgId, job)).status).toBe(204);
    expect(world.discord.messagesIn(GENERAL).length - before).toBe(1);
    expect(await lastErrorOf(org)).toBeNull();
  });

  it("asks core to retry Discord's own trouble, keeping its answer until a post works", async () => {
    const org = await world.connected();
    const before = world.discord.messagesIn(GENERAL).length;

    world.discord.fail('POST', POSTS, 500);

    const job = await deliveryOf(org, 'Outage');

    expect((await world.attemptJob(org.orgId, job)).status).toBe(500);
    expect(await lastErrorOf(org)).toBe('Discord answered 500: Refused');
    expect((await world.attemptJob(org.orgId, job)).status).toBe(204);
    expect(world.discord.messagesIn(GENERAL).length - before).toBe(1);
    expect(await lastErrorOf(org)).toBeNull();
  });

  it('asks core to retry when Discord does not answer, and says when it timed out', async () => {
    const org = await world.connected();
    const job = await deliveryOf(org, 'Silence');

    const cases = [
      [
        new DOMException('The operation timed out.', 'TimeoutError'),
        'Discord did not answer in time.',
      ],
      [
        new DOMException('This operation was aborted', 'AbortError'),
        'Discord did not answer in time.',
      ],
      [new TypeError('fetch failed'), 'fetch failed'],
    ] as const;

    await inOrder(cases, async ([error, said]) => {
      world.discord.intercept('POST', POSTS, () => Promise.reject(error));

      expect((await world.attemptJob(org.orgId, job)).status).toBe(500);
      expect(await lastErrorOf(org)).toBe(said);
    });
  });

  it("asks core to retry Discord's trouble when its answer is no error it knows", async () => {
    const org = await world.connected();
    const job = await deliveryOf(org, 'Garbled outage');

    const cases = [
      [
        new Response('<html>Bad gateway</html>', { status: 502, statusText: 'Bad Gateway' }),
        'Discord answered 502: <html>Bad gateway</html>',
      ],
      [
        new Response(null, { status: 503, statusText: 'Service Unavailable' }),
        'Discord answered 503: Service Unavailable',
      ],
      [
        Response.json(['busy'], { status: 503, statusText: 'Service Unavailable' }),
        'Discord answered 503: Service Unavailable',
      ],
    ] as const;

    await inOrder(cases, async ([response, said]) => {
      world.discord.intercept('POST', POSTS, () => Promise.resolve(response));

      expect((await world.attemptJob(org.orgId, job)).status).toBe(500);
      expect(await lastErrorOf(org)).toBe(said);
    });
  });

  it('asks core to retry an edit Discord failed, posting no second card', async () => {
    const { orgId, admin, triage } = await withCard();
    const before = world.discord.messagesIn(GENERAL).length;

    world.discord.fail('PATCH', MESSAGE, 500);
    await call(router.triages.accept, { id: triage.id }, as(admin));

    const [job] = await discordJobs(orgId);

    if (!job) throw new Error('No Discord job queued');

    expect((await world.attemptJob(orgId, job)).status).toBe(500);
    expect(world.discord.messagesIn(GENERAL).length).toBe(before);
    expect((await world.attemptJob(orgId, job)).status).toBe(204);
    expect(world.discord.messagesIn(GENERAL).slice(before)).toMatchObject([
      { body: { content: '✅ **Ada Admin** accepted the request as a task' } },
    ]);
  });

  it('posts a new card once when its reply failed and the job ran again', async () => {
    const org = await world.connected();

    await call(
      router.discord.saveTeamChannel,
      {
        id: org.channel.id,
        teamId: org.team.id,
        connectionId: org.connection.id,
        channelId: GENERAL,
        events: [...DISCORD_EVENTS],
        mention: 'here',
        mentionEvents: ['triageCreated'],
      },
      as(org.admin),
    );

    const before = world.discord.messagesIn(GENERAL).length;
    const job = await deliveryOf(org, 'Ping once');

    // The card goes through; its reply, which pings, fails.
    world.discord.intercept('POST', POSTS, () => Promise.resolve(undefined));
    world.discord.fail('POST', POSTS, 500);

    expect((await world.attemptJob(org.orgId, job)).status).toBe(500);
    expect((await world.attemptJob(org.orgId, job)).status).toBe(204);

    const [card, reply, ...rest] = world.discord.messagesIn(GENERAL).slice(before);

    expect(rest).toEqual([]);
    expect(reply?.body).toMatchObject({ message_reference: { message_id: card?.id } });
  });

  it("posts the card again when its message can't be edited, being another bot's", async () => {
    const { orgId, admin, triage } = await withCard();
    const before = world.discord.messagesIn(GENERAL).length;

    world.discord.fail('PATCH', MESSAGE, 403, 50_005);
    await call(router.triages.accept, { id: triage.id }, as(admin));
    await world.runJobs(orgId);

    const posted = world.discord.messagesIn(GENERAL).slice(before);

    expect(posted).toMatchObject([{ body: { embeds: [{ title: 'C-1 · Login broken' }] } }]);
  });
});

describe("a deleted task's card", () => {
  it('counts a card or a channel Discord no longer has as deleted, and retries what Discord failed', async () => {
    const org = await world.connected();

    const removal = async (name: string) => {
      const task = await call(
        router.tasks.create,
        { teamId: org.team.id, name, assigneeId: 'admin' },
        as(org.admin),
      );

      await world.runJobs(org.orgId);
      await call(router.tasks.remove, { id: task.id }, as(org.admin));

      const [job] = (await world.takeJobs(org.orgId)).filter(
        (each) => each.name === JOBS.discordCleanup,
      );

      if (!job) throw new Error('No cleanup job queued');

      return job;
    };

    await inOrder([10_008, 10_003], async (code) => {
      const job = await removal(`Gone ${code}`);

      world.discord.fail('DELETE', MESSAGE, 404, code);
      await world.runJob(org.orgId, job);
    });

    expect(await lastErrorOf(org)).toBeNull();

    const job = await removal('Outage');

    world.discord.fail('DELETE', MESSAGE, 500);

    expect((await world.attemptJob(org.orgId, job)).status).toBe(500);
    expect(await lastErrorOf(org)).toBe('Discord answered 500: Refused');
  });
});

describe('a delivery', () => {
  it('ends when its channel was removed while it posted', async () => {
    const { orgId, admin, team, channel } = await world.connected();
    const before = world.discord.messagesIn(GENERAL).length;

    await call(router.triages.create, { teamId: team.id, name: 'Gone midway' }, as(admin));

    const [job] = await discordJobs(orgId);

    if (!job) throw new Error('No Discord job queued');

    world.discord.intercept('POST', POSTS, async () => {
      await call(router.discord.removeTeamChannel, { id: channel.id }, as(admin));

      return undefined;
    });

    expect((await world.attemptJob(orgId, job)).status).toBe(204);
    expect(world.discord.messagesIn(GENERAL).length - before).toBe(1);
    expect(await call(router.discord.teamChannels, { teamId: team.id }, as(admin))).toEqual([]);
  });

  it("keeps an answer it can't read as the channel's error, without retrying", async () => {
    const { orgId, admin, team } = await world.connected();

    await call(router.triages.create, { teamId: team.id, name: 'Garbled' }, as(admin));

    const [job] = await discordJobs(orgId);

    if (!job) throw new Error('No Discord job queued');

    world.discord.intercept('POST', POSTS, () =>
      Promise.resolve(Response.json({ unexpected: true })),
    );

    expect((await world.attemptJob(orgId, job)).status).toBe(204);

    const [saved] = await call(router.discord.teamChannels, { teamId: team.id }, as(admin));

    expect(saved?.lastError).toContain('id');
  });
});
