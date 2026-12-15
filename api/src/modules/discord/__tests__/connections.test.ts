import { call, ORPCError } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { AUDIT, PERMISSIONS } from '#/core.ts';
import { router } from '#/router.ts';
import { vault } from '#/test/core.ts';
import { BOT_TOKEN, GUILD, OTHER_BOT_TOKEN } from '#/test/discord.ts';
import { type DiscordWorld, discordWorld, WEB_ORIGIN } from '#/test/discordFlow.ts';
import { as, auditOf, memberOf, newOrg, signalsOf } from '#/test/helpers.ts';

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

const connect = { token: BOT_TOKEN, guildId: GUILD.id, webOrigin: WEB_ORIGIN };

describe('checking a bot token', () => {
  it('names the bot, its application and its servers, marking the connected one', async () => {
    const { admin } = await world.connected();

    const checked = await call(router.discord.botGuilds, { token: ` ${BOT_TOKEN} ` }, as(admin));

    expect(checked).toEqual({
      bot: { id: '8001', username: 'operation-bot' },
      application: { id: '9001', name: 'Operation' },
      guilds: [
        {
          id: GUILD.id,
          name: 'Acme',
          iconUrl: `https://cdn.discordapp.com/icons/${GUILD.id}/abc.png`,
          connected: true,
        },
      ],
      next: null,
    });

    const outsider = memberOf(newOrg(), 'outsider');

    expect(
      (await call(router.discord.botGuilds, { token: BOT_TOKEN }, as(outsider))).guilds[0],
    ).toMatchObject({ connected: false });
  });

  it('pages through the servers 200 at a time', async () => {
    const admin = memberOf(newOrg(), 'admin');

    world.discord.addGuilds(250);

    const first = await call(router.discord.botGuilds, { token: BOT_TOKEN }, as(admin));

    expect(first.guilds).toHaveLength(200);
    expect(first.next).toBe(first.guilds.at(-1)?.id);

    const second = await call(
      router.discord.botGuilds,
      { token: BOT_TOKEN, after: first.next ?? '' },
      as(admin),
    );

    expect(second.guilds).toHaveLength(51);
    expect(second.next).toBeNull();
    expect(new Set([...first.guilds, ...second.guilds].map((guild) => guild.id)).size).toBe(251);
  });

  it('refuses a token Discord refuses', async () => {
    const admin = memberOf(newOrg(), 'admin');

    expect(await codeOf(call(router.discord.botGuilds, { token: 'nope' }, as(admin)))).toBe(
      'BAD_REQUEST',
    );
    await expect(
      call(router.discord.connect, { ...connect, token: 'nope' }, as(admin)),
    ).rejects.toThrow('Discord refused this token. Check it and paste it again.');
  });
});

describe('connecting a server', () => {
  it('keeps the token only in the vault, audits it and tells open screens', async () => {
    const orgId = newOrg();
    const admin = memberOf(orgId, 'admin');

    const connection = await call(router.discord.connect, connect, as(admin));

    expect(connection).toMatchObject({
      guildId: GUILD.id,
      guildName: 'Acme',
      applicationId: '9001',
      botUsername: 'operation-bot',
      webOrigin: WEB_ORIGIN,
      status: 'active',
    });
    expect(connection).not.toHaveProperty('botTokenSecretId');
    expect([...vault.values()].filter((secret) => secret.orgId === orgId)).toEqual([
      { orgId, value: BOT_TOKEN },
    ]);
    expect(await call(router.discord.connections, {}, as(admin))).toEqual([connection]);
    expect(await auditOf(orgId)).toMatchObject([
      { action: AUDIT.discordConnected, target_id: connection.id, target_label: 'Acme' },
    ]);
    expect(await signalsOf(orgId)).toContain('discord');
  });

  it('updates the token of a connected server in place', async () => {
    const orgId = newOrg();
    const admin = memberOf(orgId, 'admin');
    const first = await call(router.discord.connect, connect, as(admin));

    const second = await call(
      router.discord.connect,
      { ...connect, token: OTHER_BOT_TOKEN },
      as(admin),
    );

    expect(second).toMatchObject({ id: first.id, applicationId: '9002', botUsername: 'other-bot' });
    expect([...vault.values()].filter((secret) => secret.orgId === orgId)).toEqual([
      { orgId, value: OTHER_BOT_TOKEN },
    ]);
    expect(await call(router.discord.connections, {}, as(admin))).toHaveLength(1);
  });

  it('refuses a server the bot is not in, or an address with a path', async () => {
    const admin = memberOf(newOrg(), 'admin');

    expect(
      await codeOf(call(router.discord.connect, { ...connect, guildId: '999' }, as(admin))),
    ).toBe('BAD_REQUEST');
    expect(
      await codeOf(
        call(router.discord.connect, { ...connect, webOrigin: `${WEB_ORIGIN}/x` }, as(admin)),
      ),
    ).toBe('BAD_REQUEST');
  });

  it('disconnects: the channels, their cards and the token go', async () => {
    const { orgId, admin, team, connection } = await world.connected();

    expect(await call(router.discord.disconnect, { id: connection.id }, as(admin))).toEqual({
      id: connection.id,
    });
    expect(await call(router.discord.connections, {}, as(admin))).toEqual([]);
    expect(await call(router.discord.teamChannels, { teamId: team.id }, as(admin))).toEqual([]);
    expect([...vault.values()].filter((secret) => secret.orgId === orgId)).toEqual([]);
    expect((await auditOf(orgId)).map((entry) => entry.action)).toEqual([
      AUDIT.discordConnected,
      AUDIT.discordDisconnected,
    ]);
  });
});

describe("another organisation's servers", () => {
  it('are not listed, and cannot be disconnected', async () => {
    const { connection } = await world.connected();
    const outsider = memberOf(newOrg(), 'outsider');

    expect(await call(router.discord.connections, {}, as(outsider))).toEqual([]);
    expect(await codeOf(call(router.discord.disconnect, { id: connection.id }, as(outsider)))).toBe(
      'NOT_FOUND',
    );
  });
});

describe('managing Discord', () => {
  it('needs operation.discord.manage', async () => {
    const { orgId, connection } = await world.connected();

    const member = memberOf(
      orgId,
      'member',
      Object.values(PERMISSIONS).filter((action) => action !== PERMISSIONS.discordManage),
    );

    const by = as(member);

    const calls = [
      call(router.discord.connections, {}, by),
      call(router.discord.botGuilds, { token: BOT_TOKEN }, by),
      call(router.discord.connect, connect, by),
      call(router.discord.disconnect, { id: connection.id }, by),
    ];

    expect(await Promise.all(calls.map(codeOf))).toEqual([
      'FORBIDDEN',
      'FORBIDDEN',
      'FORBIDDEN',
      'FORBIDDEN',
    ]);
  });
});
