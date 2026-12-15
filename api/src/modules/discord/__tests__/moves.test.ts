import { call } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import type { DISCORD_EVENTS } from '#/db/discord.ts';
import { inOrder } from '#/lib/sequence.ts';
import { router } from '#/router.ts';
import { people } from '#/test/core.ts';
import { type DiscordWorld, discordWorld, GENERAL } from '#/test/discordFlow.ts';
import { as } from '#/test/helpers.ts';

let world: DiscordWorld;

/** Channels besides `#general`: one each team posts to alone, and one both post to. */
const QUIET = '204';
const SHARED = '205';
const FRESH = '206';

beforeAll(async () => {
  world = await discordWorld();
  people.members.set('admin', 'Ada Admin');
  people.members.set('dev', 'Dev Person');
  world.discord.addChannel(QUIET, 'quiet');
  world.discord.addChannel(SHARED, 'shared');
  world.discord.addChannel(FRESH, 'fresh');
});

afterAll(() => {
  world.server.close();
});

const Embed = z
  .object({
    color: z.number(),
    title: z.string(),
    author: z.object({ name: z.string() }),
    fields: z.array(z.object({ name: z.string(), value: z.string() }).loose()),
  })
  .loose();

const embedOf = (id: string) =>
  z.object({ embeds: z.array(Embed) }).safeParse(world.discord.message(id)?.body).data?.embeds[0];

type Org = Awaited<ReturnType<DiscordWorld['connected']>>;

const addChannel = (
  org: Org,
  teamId: string,
  channelId: string,
  events: (typeof DISCORD_EVENTS)[number][],
) =>
  call(
    router.discord.saveTeamChannel,
    { teamId, connectionId: org.connection.id, channelId, events },
    as(org.admin),
  );

const cardIn = (channelId: string, title: string) =>
  world.discord.messagesIn(channelId).find((message) => embedOf(message.id)?.title.endsWith(title))
    ?.id ?? '';

/**
 * `Core` posts everything to `#general`, assignments to `#quiet` and `#shared`; `Design` posts
 * assignments and moves to `#shared` and moves to `#fresh`. A task of Core's is assigned, so its
 * card is in Core's three channels.
 */
const setUp = async (title: string) => {
  const org = await world.connected();
  const design = await call(router.teams.create, { name: 'Design' }, as(org.admin));

  await addChannel(org, org.team.id, QUIET, ['taskAssigned']);
  await addChannel(org, org.team.id, SHARED, ['taskAssigned']);
  await addChannel(org, design.id, SHARED, ['taskAssigned', 'taskMoved']);
  await addChannel(org, design.id, FRESH, ['taskMoved']);

  const task = await call(
    router.tasks.create,
    { teamId: org.team.id, name: title, assigneeId: 'dev' },
    as(org.admin),
  );

  await world.runJobs(org.orgId);

  const cards = {
    general: cardIn(GENERAL, title),
    quiet: cardIn(QUIET, title),
    shared: cardIn(SHARED, title),
  };

  return { ...org, design, task, cards };
};

const counts = () =>
  [GENERAL, QUIET, SHARED, FRESH].map((channel) => world.discord.messagesIn(channel).length);

describe('a task moved to another team', () => {
  it("keeps a snapshot, deletes, keeps or posts its card by each channel's teams", async () => {
    const { orgId, admin, task, design, cards } = await setUp('Move me');
    const before = counts();

    await call(router.tasks.update, { id: task.id, teamId: design.id }, as(admin));
    await world.runJobs(orgId);

    const moved = '↪️ **Ada Admin** moved the task from **Core** to **Design**';

    // Core alone posts moves to #general: a grey snapshot of Core's, and a reply.
    expect(embedOf(cards.general)).toMatchObject({
      color: 0x6b_72_80,
      author: { name: 'Core · erxes Operation' },
    });
    expect(embedOf(cards.general)?.fields).toContainEqual(
      expect.objectContaining({ name: 'Moved to', value: 'Design' }),
    );
    expect(world.discord.messagesIn(GENERAL).at(-1)?.body.content).toBe(moved);

    // Core alone posts to #quiet, but not moves: the card goes.
    expect(world.discord.message(cards.quiet)).toBeUndefined();

    // Both post to #shared: the same card, now Design's, edited with the move.
    expect(embedOf(cards.shared)?.author.name).toBe('Design · erxes Operation');
    expect(world.discord.messagesIn(SHARED).at(-1)?.body.content).toBe(moved);

    // Design alone posts to #fresh: a new card.
    const fresh = world.discord.messagesIn(FRESH).slice(before[3]);

    expect(fresh).toHaveLength(1);
    expect(embedOf(fresh[0]?.id ?? '')?.author.name).toBe('Design · erxes Operation');

    // Later events never touch the snapshot; #shared's card is Design's now.
    const after = counts();

    await call(router.tasks.update, { id: task.id, assigneeId: 'admin' }, as(admin));
    await world.runJobs(orgId);

    expect(counts()).toEqual([after[0], after[1], (after[2] ?? 0) + 1, after[3]]);
    expect(embedOf(cards.general)?.color).toBe(0x6b_72_80);
    expect(world.discord.messagesIn(SHARED).at(-1)?.body.message_reference).toMatchObject({
      message_id: cards.shared,
    });
  });

  it('changes nothing more when its jobs run twice', async () => {
    const { orgId, admin, task, design } = await setUp('Twice');

    await call(router.tasks.update, { id: task.id, teamId: design.id }, as(admin));

    const jobs = await world.takeJobs(orgId);

    await inOrder(jobs, (job) => world.runJob(orgId, job));

    const once = counts();

    await inOrder(jobs, (job) => world.runJob(orgId, job));

    expect(counts()).toEqual(once);
  });

  it('posts no card in the old team’s channel for an event queued before the move', async () => {
    const { orgId, admin, task, design, cards } = await setUp('Late');

    await call(router.tasks.update, { id: task.id, assigneeId: 'admin' }, as(admin));
    await call(router.tasks.update, { id: task.id, teamId: design.id }, as(admin));
    await world.runJobs(orgId);

    expect(world.discord.message(cards.quiet)).toBeUndefined();
    expect(cardIn(QUIET, 'Late')).toBe('');

    // No mapping was left behind either: a later event posts nothing in `#quiet`.
    const quiet = world.discord.messagesIn(QUIET).length;

    await call(router.tasks.update, { id: task.id, assigneeId: 'dev' }, as(admin));
    await world.runJobs(orgId);

    expect(world.discord.messagesIn(QUIET)).toHaveLength(quiet);
  });

  it("leaves another organisation's cards alone", async () => {
    const theirs = await setUp('Theirs');
    const ours = await setUp('Ours');
    const before = world.discord.message(theirs.cards.general)?.body;

    await call(router.tasks.update, { id: ours.task.id, teamId: ours.design.id }, as(ours.admin));
    await world.runJobs(ours.orgId);

    expect(world.discord.message(theirs.cards.general)?.body).toEqual(before);
    expect(world.discord.message(theirs.cards.quiet)).toBeDefined();
    expect(await world.takeJobs(theirs.orgId)).toEqual([]);
  });
});
