import { call, ORPCError } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { router } from '#/router.ts';
import { vault } from '#/test/core.ts';
import { BOT_TOKEN, GUILD, OTHER_BOT_TOKEN } from '#/test/discord.ts';
import { CLIENT_SECRET } from '#/test/discordOAuth.ts';
import { type DiscordWorld, discordWorld, WEB_ORIGIN } from '#/test/discordFlow.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

let world: DiscordWorld;

beforeAll(async () => {
  world = await discordWorld();
});

afterAll(() => {
  world.server.close();
});

const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => ({ code: 'ok', message: '' }),
    (error: unknown) =>
      error instanceof ORPCError
        ? { code: String(error.code), message: error.message }
        : { code: 'thrown', message: String(error) },
  );

const secretsOf = (orgId: string) =>
  [...vault.values()].filter((secret) => secret.orgId === orgId).map((secret) => secret.value);

describe('member linking on a server', () => {
  it('lists the redirect address to paste into the Developer Portal', async () => {
    const { orgId, admin } = await world.connected();

    expect(await call(router.discord.connections, {}, as(admin))).toMatchObject([
      {
        hasClientSecret: false,
        memberLinkingPaused: false,
        oauthRedirectUri: `${WEB_ORIGIN}/core/v1/plugins/operation/public/${orgId}/discord/oauth`,
      },
    ]);
  });

  it('saves a client secret Discord accepts in the vault, and turns linking on', async () => {
    const { orgId, admin, connection } = await world.connected();
    const member = memberOf(orgId, 'dev', [PERMISSIONS.teamView]);

    expect(await call(router.discord.myAccount, {}, as(member))).toEqual({
      linkingEnabled: false,
      link: null,
    });

    const saved = await call(
      router.discord.setClientSecret,
      { connectionId: connection.id, clientSecret: ` ${CLIENT_SECRET} ` },
      as(admin),
    );

    expect(saved).toMatchObject({ id: connection.id, hasClientSecret: true });
    expect(saved).not.toHaveProperty('clientSecretSecretId');
    expect(secretsOf(orgId)).toEqual([BOT_TOKEN, CLIENT_SECRET]);
    expect(await call(router.discord.myAccount, {}, as(member))).toMatchObject({
      linkingEnabled: true,
    });
  });

  it('refuses a client secret Discord refuses, and keeps nothing', async () => {
    const { orgId, admin, connection } = await world.connected();

    expect(
      await failure(
        call(
          router.discord.setClientSecret,
          { connectionId: connection.id, clientSecret: 'wrong' },
          as(admin),
        ),
      ),
    ).toEqual({
      code: 'BAD_REQUEST',
      message:
        'Discord refused this client secret. Copy it again from OAuth2 in the Developer Portal.',
    });
    expect(secretsOf(orgId)).toEqual([BOT_TOKEN]);
  });

  it('pauses and resumes linking, keeping the secret', async () => {
    const { orgId, admin, connection } = await world.linking();
    const input = { connectionId: connection.id };

    expect(
      await call(router.discord.setMemberLinking, { ...input, enabled: false }, as(admin)),
    ).toMatchObject({ hasClientSecret: true, memberLinkingPaused: true });
    expect(await call(router.discord.myAccount, {}, as(admin))).toMatchObject({
      linkingEnabled: false,
    });
    expect(secretsOf(orgId)).toContain(CLIENT_SECRET);

    expect(
      await call(router.discord.setMemberLinking, { ...input, enabled: true }, as(admin)),
    ).toMatchObject({ memberLinkingPaused: false });
    expect(await call(router.discord.myAccount, {}, as(admin))).toMatchObject({
      linkingEnabled: true,
    });
  });

  it('refuses to resume when Discord no longer takes the saved secret', async () => {
    const { admin, connection } = await world.linking();
    const input = { connectionId: connection.id };

    await call(router.discord.setMemberLinking, { ...input, enabled: false }, as(admin));
    world.discord.fail('POST', /^\/oauth2\/token$/, 401);

    expect(
      await failure(call(router.discord.setMemberLinking, { ...input, enabled: true }, as(admin))),
    ).toEqual({
      code: 'BAD_REQUEST',
      message:
        'The saved client secret no longer works. Save a new one from OAuth2 in the Developer Portal.',
    });
    expect(await call(router.discord.connections, {}, as(admin))).toMatchObject([
      { memberLinkingPaused: true },
    ]);
  });

  it('clears the secret from the vault, which turns linking off', async () => {
    const { orgId, admin, connection } = await world.linking();

    expect(
      await call(router.discord.clearClientSecret, { connectionId: connection.id }, as(admin)),
    ).toMatchObject({ hasClientSecret: false });
    expect(secretsOf(orgId)).toEqual([BOT_TOKEN]);
    expect(
      await failure(
        call(
          router.discord.setMemberLinking,
          { connectionId: connection.id, enabled: true },
          as(admin),
        ),
      ),
    ).toMatchObject({ code: 'BAD_REQUEST', message: 'Save the client secret first' });
  });

  it("forgets the secret when another application's bot takes the server over", async () => {
    const { orgId, admin } = await world.linking();

    await call(
      router.discord.connect,
      { token: OTHER_BOT_TOKEN, guildId: GUILD.id, webOrigin: WEB_ORIGIN },
      as(admin),
    );

    expect(await call(router.discord.connections, {}, as(admin))).toMatchObject([
      { hasClientSecret: false },
    ]);
    expect(secretsOf(orgId)).toEqual([OTHER_BOT_TOKEN]);
  });

  it("can't reach another organisation's server, nor without the permission", async () => {
    const { admin, connection } = await world.linking();
    const outsider = memberOf(newOrg(), 'outsider');
    const viewer = memberOf(admin.orgId, 'viewer', [PERMISSIONS.teamView]);
    const input = { connectionId: connection.id };

    for (const someone of [outsider, viewer]) {
      const expected = someone === outsider ? 'NOT_FOUND' : 'FORBIDDEN';

      expect(
        await failure(
          call(
            router.discord.setClientSecret,
            { ...input, clientSecret: CLIENT_SECRET },
            as(someone),
          ),
        ),
      ).toMatchObject({ code: expected });
      expect(
        await failure(call(router.discord.clearClientSecret, input, as(someone))),
      ).toMatchObject({ code: expected });
      expect(
        await failure(
          call(router.discord.setMemberLinking, { ...input, enabled: false }, as(someone)),
        ),
      ).toMatchObject({ code: expected });
    }

    expect(await call(router.discord.myAccount, {}, as(outsider))).toEqual({
      linkingEnabled: false,
      link: null,
    });
  });
});
