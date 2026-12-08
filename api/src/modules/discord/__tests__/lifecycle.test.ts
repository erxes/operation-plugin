import { call } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { JOBS } from '#/jobNames.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { inOrder } from '#/lib/sequence.ts';
import { router } from '#/router.ts';
import { people } from '#/test/core.ts';
import { type DiscordWorld, discordWorld, GENERAL } from '#/test/discordFlow.ts';
import { submitReport, UPDATES } from '#/test/discordInteractions.ts';
import { DISCORD_USERS } from '#/test/discordOAuth.ts';
import { as, memberOf } from '#/test/helpers.ts';

let world: DiscordWorld;

beforeAll(async () => {
  world = await discordWorld();
  people.members.set('admin', 'Ada Admin');
  people.members.set('dev', 'Dev Person');
});

afterAll(() => {
  world.server.close();
});

const Embed = z.object({ color: z.number() }).loose();

const colorOf = (id: string) =>
  z.object({ embeds: z.array(Embed) }).safeParse(world.discord.message(id)?.body).data?.embeds[0]
    ?.color;

type Org = Awaited<ReturnType<DiscordWorld['connected']>>;

const statusOf = async (org: Org, type: number) => {
  const [status] = await call(router.statuses.list, { teamId: org.team.id, type }, as(org.admin));

  return status?.id ?? '';
};

/** Moves the task to the team's first status of `type` and runs the jobs it queued. */
const moveTo = async (org: Org, id: string, type: number) => {
  await call(router.tasks.update, { id, statusId: await statusOf(org, type) }, as(org.admin));
  await world.runJobs(org.orgId);
};

/** A task assigned to Dev, its card posted in `#general`. */
const assigned = async (org: Org) => {
  const task = await call(
    router.tasks.create,
    { teamId: org.team.id, name: 'Export', assigneeId: 'dev' },
    as(org.admin),
  );

  await world.runJobs(org.orgId);

  const card = world.discord.messagesIn(GENERAL).at(-1)?.id ?? '';

  return { task, card };
};

const contentSince = (channelId: string, count: number) =>
  world.discord
    .messagesIn(channelId)
    .slice(count)
    .map((message) => message.body.content);

describe('a task cancelled or reopened', () => {
  it('edits its card and replies, only when it leaves or comes back from done or cancelled', async () => {
    const org = await world.connected();
    const { task, card } = await assigned(org);
    const before = world.discord.messagesIn(GENERAL).length;

    await moveTo(org, task.id, STATUS_TYPES.cancelled);

    expect(colorOf(card)).toBe(0xef_44_44);

    await moveTo(org, task.id, STATUS_TYPES.started);
    await moveTo(org, task.id, STATUS_TYPES.unstarted);
    await moveTo(org, task.id, STATUS_TYPES.completed);
    await moveTo(org, task.id, STATUS_TYPES.cancelled);
    await moveTo(org, task.id, STATUS_TYPES.backlog);

    expect(contentSince(GENERAL, before)).toEqual([
      '🚫 **Ada Admin** cancelled the task',
      '🔄 **Ada Admin** reopened the task',
      '🎉 **Ada Admin** completed the task',
      '🚫 **Ada Admin** cancelled the task',
      '🔄 **Ada Admin** reopened the task',
    ]);
    expect(colorOf(card)).toBe(0x3b_82_f6);
  });

  it('replies once when its job runs twice', async () => {
    const org = await world.connected();
    const { task } = await assigned(org);
    const before = world.discord.messagesIn(GENERAL).length;

    await call(
      router.tasks.update,
      { id: task.id, statusId: await statusOf(org, STATUS_TYPES.cancelled) },
      as(org.admin),
    );

    const jobs = (await world.takeJobs(org.orgId)).filter(
      (job) => job.name === JOBS.discordDeliver,
    );

    await inOrder([...jobs, ...jobs], (job) => world.runJob(org.orgId, job));

    expect(world.discord.messagesIn(GENERAL).length - before).toBe(1);
  });

  it("tells the reporter in the customer channel, and nobody in another organisation's", async () => {
    const org = await world.withCustomers();
    const other = await world.connected();
    const reporter = DISCORD_USERS.mallory.id;

    await world.interact(org.orgId, submitReport(UPDATES, { title: 'Sync stops' }));

    const [request] = (await call(router.triages.list, { teamId: org.team.id }, as(org.admin)))
      .items;

    const id = request?.id ?? '';

    await call(router.triages.accept, { id }, as(org.admin));
    await world.runJobs(org.orgId);

    const before = world.discord.messagesIn(UPDATES).length;
    const theirs = world.discord.messagesIn(GENERAL).length;

    await moveTo(org, id, STATUS_TYPES.cancelled);
    await moveTo(org, id, STATUS_TYPES.unstarted);

    expect(contentSince(UPDATES, before)).toEqual([
      `<@${reporter}> 🚫 **C-1 · Sync stops** was cancelled.`,
      `<@${reporter}> 🔄 **C-1 · Sync stops** was reopened and is being worked on again.`,
    ]);
    expect(await world.takeJobs(other.orgId)).toEqual([]);
    expect(world.discord.messagesIn(GENERAL).length - theirs).toBe(2);
  });
});

/** `#general` posts assignments and completions, with `mention` when given. */
const save = (
  org: Org,
  mention?: {
    mention?: 'none' | 'here' | 'everyone';
    mentionEvents?: ('taskAssigned' | 'taskCompleted' | 'triageCreated')[];
  },
) =>
  call(
    router.discord.saveTeamChannel,
    {
      id: org.channel.id,
      teamId: org.team.id,
      connectionId: org.connection.id,
      channelId: GENERAL,
      events: ['taskAssigned', 'taskCompleted'],
      ...mention,
    },
    as(org.admin),
  );

describe("a channel's mention", () => {
  it('keeps only the events the channel posts, and keeps the mention when left out', async () => {
    const org = await world.connected();

    expect(org.channel).toMatchObject({ mention: 'none', mentionEvents: [] });

    await save(org, { mention: 'here', mentionEvents: ['taskAssigned', 'triageCreated'] });

    expect(await save(org)).toMatchObject({ mention: 'here', mentionEvents: ['taskAssigned'] });
    expect(
      await call(router.discord.teamChannels, { teamId: org.team.id }, as(org.admin)),
    ).toMatchObject([{ mention: 'here', mentionEvents: ['taskAssigned'] }]);
  });

  it('starts the reply of its events with @here, letting Discord ping, and only theirs', async () => {
    const org = await world.connected();
    const plain = await world.connected();

    people.members.set('eve', '@everyone Eve');
    await save(org, { mention: 'here', mentionEvents: ['taskAssigned'] });

    const before = world.discord.messagesIn(GENERAL).length;

    const task = await call(
      router.tasks.create,
      { teamId: org.team.id, name: 'Ping', assigneeId: 'dev' },
      as(memberOf(org.orgId, 'eve')),
    );

    await world.runJobs(org.orgId);
    await moveTo(org, task.id, STATUS_TYPES.completed);

    const [card, reply, done] = world.discord.messagesIn(GENERAL).slice(before);

    expect(card?.body.content).toBeUndefined();
    expect(reply?.body).toMatchObject({
      content: '@here 👤 **@​everyone Eve** assigned the task to **Dev Person**',
      allowed_mentions: { parse: ['everyone'] },
      message_reference: { message_id: card?.id },
    });
    expect(done?.body).toMatchObject({
      content: '🎉 **Ada Admin** completed the task',
      allowed_mentions: { parse: [] },
    });

    // Another organisation's channel mentions nobody.
    await assigned(plain);
    expect(world.discord.messagesIn(GENERAL).at(-1)?.body.content).toBeUndefined();
  });

  it('pings nobody once it is none', async () => {
    const org = await world.connected();

    await save(org, { mention: 'everyone', mentionEvents: ['taskAssigned'] });
    await save(org, { mention: 'none' });

    const before = world.discord.messagesIn(GENERAL).length;

    await assigned(org);

    expect(world.discord.messagesIn(GENERAL).slice(before)).toHaveLength(1);
  });
});
