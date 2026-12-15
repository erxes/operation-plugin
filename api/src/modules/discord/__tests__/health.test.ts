import { call } from '@orpc/server';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vite-plus/test';
import { inOrder } from '#/lib/sequence.ts';
import { router } from '#/router.ts';
import { people } from '#/test/core.ts';
import { BOT_TOKEN, GUILD } from '#/test/discord.ts';
import { type DiscordWorld, discordWorld, GENERAL, WEB_ORIGIN } from '#/test/discordFlow.ts';
import { submitReport, UPDATES } from '#/test/discordInteractions.ts';
import { as } from '#/test/helpers.ts';

let world: DiscordWorld;

beforeAll(async () => {
  world = await discordWorld();
  people.members.set('admin', 'Ada Admin');
});

afterAll(() => {
  world.server.close();
});

afterEach(() => {
  world.discord.rejoin();
});

const BOT_LEFT =
  'The bot is no longer in this Discord server. Add it back, then update the bot token.';

const MISSING_ACCESS = "The bot can't post in this channel. Check its permissions in Discord.";

type Org = Awaited<ReturnType<DiscordWorld['connected']>>;

const request = async (org: Org, name: string) => {
  await call(router.triages.create, { teamId: org.team.id, name }, as(org.admin));
  await world.runJobs(org.orgId);
};

const connectionOf = async (org: Org) =>
  (await call(router.discord.connections, {}, as(org.admin)))[0];

describe('a refused post', () => {
  it('keeps Missing Access on the channel when the bot is still in the server', async () => {
    const org = await world.connected();

    world.discord.fail('POST', /^\/channels\/201\/messages$/, 403, 50_001);
    await request(org, 'Hidden');

    expect(await connectionOf(org)).toMatchObject({ status: 'active', statusReason: null });
    expect(
      await call(router.discord.teamChannels, { teamId: org.team.id }, as(org.admin)),
    ).toMatchObject([{ lastError: MISSING_ACCESS }]);
  });

  it('breaks the connection once the bot left the server, and nothing posts until a new token', async () => {
    const org = await world.connected();
    const other = await world.connected();
    const before = world.discord.messagesIn(GENERAL).length;

    world.discord.leave();
    world.discord.fail('POST', /^\/channels\/201\/messages$/, 403, 50_001);
    await request(org, 'Gone');

    expect(await connectionOf(org)).toMatchObject({ status: 'broken', statusReason: BOT_LEFT });
    expect(await connectionOf(other)).toMatchObject({ status: 'active' });

    world.discord.rejoin();
    await request(org, 'Skipped');

    expect(world.discord.messagesIn(GENERAL).length).toBe(before);

    // Update token: connecting again with a working token mends it.
    await call(
      router.discord.connect,
      { token: BOT_TOKEN, guildId: GUILD.id, webOrigin: WEB_ORIGIN },
      as(org.admin),
    );

    expect(await connectionOf(org)).toMatchObject({ status: 'active', statusReason: null });

    await request(org, 'Back');

    expect(world.discord.messagesIn(GENERAL).length - before).toBe(1);
  });

  it('breaks the connection once the bot left, whether the post met Unknown Channel or Unknown Guild', async () => {
    await inOrder([10_003, 10_004], async (code) => {
      const org = await world.connected();

      world.discord.leave();
      world.discord.fail('POST', /^\/channels\/201\/messages$/, 404, code);
      await request(org, `Gone ${code}`);

      expect(await connectionOf(org)).toMatchObject({ status: 'broken', statusReason: BOT_LEFT });

      world.discord.rejoin();
    });
  });

  it('keeps the connection when Discord fails to say where the bot is, and breaks it on Missing Access', async () => {
    const org = await world.connected();

    world.discord.fail('POST', /^\/channels\/201\/messages$/, 403, 50_001);
    world.discord.fail('GET', /^\/guilds\/111$/, 500);
    await request(org, 'Unsure');

    expect(await connectionOf(org)).toMatchObject({ status: 'active' });

    world.discord.fail('POST', /^\/channels\/201\/messages$/, 403, 50_001);
    world.discord.fail('GET', /^\/guilds\/111$/, 403, 50_001);
    await request(org, 'Locked out');

    expect(await connectionOf(org)).toMatchObject({ status: 'broken', statusReason: BOT_LEFT });
  });

  it("keeps a customer channel's Unknown Channel on it while the bot is in the server", async () => {
    const org = await world.withCustomers();

    await world.interact(org.orgId, submitReport(UPDATES, { title: 'Lost channel' }));
    await world.runJobs(org.orgId);

    const [report] = (await call(router.triages.list, { teamId: org.team.id }, as(org.admin)))
      .items;

    world.discord.fail('POST', /^\/channels\/202\/messages$/, 404, 10_003);
    await call(router.triages.accept, { id: report?.id ?? '' }, as(org.admin));
    await world.runJobs(org.orgId);

    expect(await connectionOf(org)).toMatchObject({ status: 'active' });
    expect(await call(router.discord.customerChannels, {}, as(org.admin))).toMatchObject([
      { channelId: UPDATES, lastError: 'The Discord channel no longer exists.' },
    ]);
  });
});
