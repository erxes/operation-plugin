import { call, ORPCError } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { router } from '#/router.ts';
import { BOT_TOKEN } from '#/test/discord.ts';
import { type DiscordWorld, discordWorld, GENERAL } from '#/test/discordFlow.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

let world: DiscordWorld;

beforeAll(async () => {
  world = await discordWorld();
});

afterAll(() => {
  world.server.close();
});

const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'ok',
    (error: unknown) => (error instanceof ORPCError ? String(error.code) : 'thrown'),
  );

describe("a team's Discord channels", () => {
  it("lists the server's text channels in Discord's order", async () => {
    const { admin, connection } = await world.connected();

    expect(await call(router.discord.channels, { connectionId: connection.id }, as(admin))).toEqual(
      [
        { id: '202', name: 'updates' },
        { id: GENERAL, name: 'general' },
      ],
    );
  });

  it('adds a channel the bot sees, changes it, and refuses a second one like it', async () => {
    const { admin, team, connection, channel } = await world.connected();

    expect(channel).toMatchObject({
      teamId: team.id,
      channelId: GENERAL,
      channelName: 'general',
      isActive: true,
      lastError: null,
    });

    const changed = await call(
      router.discord.saveTeamChannel,
      {
        id: channel.id,
        teamId: team.id,
        connectionId: connection.id,
        channelId: '202',
        events: ['taskCompleted', 'taskCompleted'],
        isActive: false,
      },
      as(admin),
    );

    expect(changed).toMatchObject({
      id: channel.id,
      channelId: '202',
      channelName: 'updates',
      events: ['taskCompleted'],
      isActive: false,
    });
    expect(await call(router.discord.teamChannels, { teamId: team.id }, as(admin))).toEqual([
      changed,
    ]);

    const again = {
      teamId: team.id,
      connectionId: connection.id,
      channelId: '202',
      events: ['triageCreated' as const],
    };

    expect(await codeOf(call(router.discord.saveTeamChannel, again, as(admin)))).toBe('CONFLICT');
    expect(
      await codeOf(call(router.discord.saveTeamChannel, { ...again, channelId: '203' }, as(admin))),
    ).toBe('BAD_REQUEST');
    expect(
      await codeOf(call(router.discord.saveTeamChannel, { ...again, events: [] }, as(admin))),
    ).toBe('BAD_REQUEST');
  });

  it("lists every team's channels without a team", async () => {
    const { admin, connection, channel } = await world.connected();
    const other = await call(router.teams.create, { name: 'Support' }, as(admin));

    const added = await call(
      router.discord.saveTeamChannel,
      {
        teamId: other.id,
        connectionId: connection.id,
        channelId: '202',
        events: ['triageCreated'],
      },
      as(admin),
    );

    expect((await call(router.discord.teamChannels, {}, as(admin))).map((each) => each.id)).toEqual(
      [channel.id, added.id],
    );
  });

  it('removes a channel', async () => {
    const { admin, team, channel } = await world.connected();

    expect(await call(router.discord.removeTeamChannel, { id: channel.id }, as(admin))).toEqual({
      id: channel.id,
    });
    expect(await call(router.discord.teamChannels, { teamId: team.id }, as(admin))).toEqual([]);
  });

  it('posts a test message and keeps when it went', async () => {
    const { admin, channel } = await world.connected();

    const sent = await call(router.discord.sendTestMessage, { id: channel.id }, as(admin));

    expect(sent.lastSentAt).toBeInstanceOf(Date);
    expect(world.discord.messagesIn(GENERAL).at(-1)?.body).toMatchObject({
      embeds: [{ title: 'erxes Operation is connected' }],
      allowed_mentions: { parse: [] },
    });
  });

  it('keeps why a test message failed, and breaks the connection when Discord refuses the token', async () => {
    const { admin, team, connection, channel } = await world.connected();

    world.discord.fail('POST', /^\/channels\/201\/messages$/, 403, 50_001);

    expect(await codeOf(call(router.discord.sendTestMessage, { id: channel.id }, as(admin)))).toBe(
      'BAD_REQUEST',
    );
    expect(await call(router.discord.teamChannels, { teamId: team.id }, as(admin))).toMatchObject([
      { lastError: "The bot can't post in this channel. Check its permissions in Discord." },
    ]);

    world.discord.fail('POST', /^\/channels\/201\/messages$/, 401);

    expect(await codeOf(call(router.discord.sendTestMessage, { id: channel.id }, as(admin)))).toBe(
      'BAD_REQUEST',
    );
    expect(await call(router.discord.connections, {}, as(admin))).toMatchObject([
      { id: connection.id, status: 'broken' },
    ]);

    // A new token mends it.
    await call(
      router.discord.connect,
      { token: BOT_TOKEN, guildId: connection.guildId, webOrigin: connection.webOrigin },
      as(admin),
    );

    expect(await codeOf(call(router.discord.sendTestMessage, { id: channel.id }, as(admin)))).toBe(
      'ok',
    );
  });
});

/** The error a member's call ends with, as its code and words. */
const refusalOf = (promise: Promise<unknown>) =>
  promise.then(
    () => ({ code: 'ok', message: '' }),
    (error: unknown) =>
      error instanceof ORPCError
        ? { code: String(error.code), message: error.message }
        : { code: 'thrown', message: String(error) },
  );

describe('a refusal a member meets', () => {
  it('says to wait, what Discord said of the server or channel, or why the token failed', async () => {
    const { admin, connection, channel } = await world.connected();
    const CHANNELS = /^\/guilds\/111\/channels$/;
    const POSTS = /^\/channels\/201\/messages$/;

    const listChannels = () =>
      call(router.discord.channels, { connectionId: connection.id }, as(admin));

    const sendTest = () => call(router.discord.sendTestMessage, { id: channel.id }, as(admin));

    world.discord.fail('GET', CHANNELS, 429);

    expect(await refusalOf(listChannels())).toEqual({
      code: 'TOO_MANY_REQUESTS',
      message: 'Discord asks to wait. Try again in a few seconds.',
    });

    world.discord.fail('GET', CHANNELS, 404, 10_004);

    expect(await refusalOf(listChannels())).toEqual({
      code: 'BAD_REQUEST',
      message: 'Discord answered 404: Refused',
    });

    world.discord.fail('GET', CHANNELS, 500);

    // Discord's own failure reaches the member unchanged, as a server error.
    const outage = await refusalOf(listChannels());

    expect(outage.code).toBe('thrown');
    expect(outage.message).toContain('Discord answered 500: Refused');

    world.discord.fail('POST', POSTS, 403, 50_013);

    expect(await refusalOf(sendTest())).toEqual({
      code: 'BAD_REQUEST',
      message: "The bot can't post in this channel. Check its permissions in Discord.",
    });

    world.discord.fail('POST', POSTS, 404, 10_003);

    expect(await refusalOf(sendTest())).toEqual({
      code: 'BAD_REQUEST',
      message: 'The Discord channel no longer exists.',
    });

    world.discord.fail('GET', CHANNELS, 401);

    expect(await refusalOf(listChannels())).toEqual({
      code: 'BAD_REQUEST',
      message: 'Discord refused the bot token. Update the token.',
    });
  });
});

describe("another organisation's team channels", () => {
  it('are out of reach', async () => {
    const { team, connection, channel } = await world.connected();
    const outsider = memberOf(newOrg(), 'outsider');
    const by = as(outsider);

    expect(await call(router.discord.teamChannels, { teamId: team.id }, by)).toEqual([]);

    const calls = [
      call(router.discord.channels, { connectionId: connection.id }, by),
      call(
        router.discord.saveTeamChannel,
        {
          teamId: team.id,
          connectionId: connection.id,
          channelId: GENERAL,
          events: ['taskAssigned'],
        },
        by,
      ),
      call(router.discord.removeTeamChannel, { id: channel.id }, by),
      call(router.discord.sendTestMessage, { id: channel.id }, by),
    ];

    expect(await Promise.all(calls.map(codeOf))).toEqual([
      'NOT_FOUND',
      'NOT_FOUND',
      'NOT_FOUND',
      'NOT_FOUND',
    ]);
  });
});

describe("managing a team's Discord channels", () => {
  it('needs operation.discord.manage', async () => {
    const { orgId, team, connection, channel } = await world.connected();

    const lead = memberOf(
      orgId,
      'lead',
      Object.values(PERMISSIONS).filter((action) => action !== PERMISSIONS.discordManage),
    );

    const by = as(lead);

    const calls = [
      call(router.discord.channels, { connectionId: connection.id }, by),
      call(router.discord.teamChannels, { teamId: team.id }, by),
      call(
        router.discord.saveTeamChannel,
        {
          teamId: team.id,
          connectionId: connection.id,
          channelId: '202',
          events: ['taskAssigned'],
        },
        by,
      ),
      call(router.discord.removeTeamChannel, { id: channel.id }, by),
      call(router.discord.sendTestMessage, { id: channel.id }, by),
    ];

    expect(await Promise.all(calls.map(codeOf))).toEqual(Array(5).fill('FORBIDDEN'));
  });
});
