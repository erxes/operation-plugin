import { call, ORPCError } from '@orpc/server';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { router } from '#/router.ts';
import { DISCORD_USERS } from '#/test/discordOAuth.ts';
import { type DiscordWorld, discordWorld, WEB_ORIGIN } from '#/test/discordFlow.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

let world: DiscordWorld;

beforeAll(async () => {
  world = await discordWorld();
});

afterAll(() => {
  world.server.close();
});

afterEach(() => {
  vi.useRealTimers();
});

const ACCOUNT_PAGE = `${WEB_ORIGIN}/operation/settings/discord?tab=account`;

const EXPIRED =
  'This Discord sign-in has expired or was started from another erxes account. Start again from your own account.';

const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => ({ code: 'ok', message: '' }),
    (error: unknown) =>
      error instanceof ORPCError
        ? { code: String(error.code), message: error.message }
        : { code: 'thrown', message: String(error) },
  );

/** Where erxes sent the browser, and what the account page reads from it. */
const landing = (response: Response) => {
  expect(response.status).toBe(302);

  const location = response.headers.get('location') ?? '';
  const url = new URL(location);

  return {
    page: `${url.origin}${url.pathname}?tab=${url.searchParams.get('tab')}`,
    token: url.searchParams.get('discordLink'),
    error: url.searchParams.get('discordLinkError'),
  };
};

/** An organisation with linking on, and a member of it who views Operation. */
const withMember = async () => {
  const org = await world.linking();

  return { ...org, dev: memberOf(org.orgId, 'dev', [PERMISSIONS.teamView]) };
};

describe("linking a member's Discord account", () => {
  it('signs in with Discord, comes back to erxes, and links once the member confirms', async () => {
    const { dev } = await withMember();
    const back = landing(await world.signIn(dev, DISCORD_USERS.ada));

    expect(back).toMatchObject({ page: ACCOUNT_PAGE, error: null });
    expect(back.token).toMatch(/^[\w-]{32}$/);
    expect(world.discord.revoked().size).toBeGreaterThan(0);
    // Discord's callback links nothing by itself.
    expect(await call(router.discord.myAccount, {}, as(dev))).toEqual({
      linkingEnabled: true,
      link: null,
    });

    const linked = await call(router.discord.confirmLink, { token: back.token ?? '' }, as(dev));

    expect(linked).toMatchObject({
      userId: 'dev',
      discordUserId: '7001',
      username: 'ada',
      displayName: 'Ada L',
      avatarUrl: 'https://cdn.discordapp.com/avatars/7001/ava.png',
    });
    expect(await call(router.discord.myAccount, {}, as(dev))).toEqual({
      linkingEnabled: true,
      link: linked,
    });
    expect(
      await failure(call(router.discord.confirmLink, { token: back.token ?? '' }, as(dev))),
    ).toMatchObject({ code: 'BAD_REQUEST' });
  });

  it("confirms with the callback's one-time token, never the sign-in's state", async () => {
    const { dev } = await withMember();
    const { url } = await call(router.discord.startLink, {}, as(dev));
    const state = new URL(url).searchParams.get('state') ?? '';

    const back = landing(
      await world.callback(dev.orgId, world.discord.authorize(url, DISCORD_USERS.ada).search),
    );

    expect(back.token).toMatch(/^[\w-]{32}$/);
    expect(back.token).not.toBe(state);
    expect(
      await failure(call(router.discord.confirmLink, { token: state }, as(dev))),
    ).toMatchObject({ code: 'BAD_REQUEST', message: EXPIRED });
    expect(
      await call(router.discord.confirmLink, { token: back.token ?? '' }, as(dev)),
    ).toMatchObject({ userId: 'dev', discordUserId: DISCORD_USERS.ada.id });
  });

  it("can't link the account of someone who opened another member's sign-in (login CSRF)", async () => {
    const { orgId, dev } = await withMember();
    const mallory = memberOf(orgId, 'mallory', [PERMISSIONS.teamView]);
    // Mallory starts a sign-in and sends its Discord page to dev, who signs in there.
    const { url } = await call(router.discord.startLink, {}, as(mallory));
    const state = new URL(url).searchParams.get('state') ?? '';

    const back = landing(
      await world.callback(orgId, world.discord.authorize(url, DISCORD_USERS.dev).search),
    );

    // Mallory knows only the state, which confirms nothing.
    expect(await failure(call(router.discord.confirmLink, { token: state }, as(mallory)))).toEqual({
      code: 'BAD_REQUEST',
      message: EXPIRED,
    });
    // Dev's browser has the token, but the sign-in is not dev's, and it is used up.
    expect(
      await failure(call(router.discord.confirmLink, { token: back.token ?? '' }, as(dev))),
    ).toEqual({ code: 'BAD_REQUEST', message: EXPIRED });
    expect(
      await failure(call(router.discord.confirmLink, { token: back.token ?? '' }, as(mallory))),
    ).toMatchObject({ code: 'BAD_REQUEST' });

    for (const member of [dev, mallory]) {
      expect(await call(router.discord.myAccount, {}, as(member))).toMatchObject({ link: null });
    }
  });

  it('refuses a Discord account another member linked already', async () => {
    const { orgId, dev } = await withMember();
    const other = memberOf(orgId, 'other', [PERMISSIONS.teamView]);

    for (const member of [dev, other]) {
      const { token } = landing(await world.signIn(member, DISCORD_USERS.dev));

      const confirmed = await failure(
        call(router.discord.confirmLink, { token: token ?? '' }, as(member)),
      );

      expect(confirmed.code).toBe(member === dev ? 'ok' : 'CONFLICT');
    }

    expect(await call(router.discord.myAccount, {}, as(other))).toMatchObject({ link: null });
  });

  it('relinks a member to the account they sign in with next', async () => {
    const { dev } = await withMember();

    for (const user of [DISCORD_USERS.ada, DISCORD_USERS.dev]) {
      const { token } = landing(await world.signIn(dev, user));

      await call(router.discord.confirmLink, { token: token ?? '' }, as(dev));
    }

    expect(await call(router.discord.myAccount, {}, as(dev))).toMatchObject({
      link: { discordUserId: DISCORD_USERS.dev.id, displayName: null, avatarUrl: null },
    });
  });

  it('sends a cancelled sign-in back with cancelled', async () => {
    const { dev } = await withMember();

    expect(landing(await world.signIn(dev, 'cancel'))).toMatchObject({
      page: ACCOUNT_PAGE,
      token: null,
      error: 'cancelled',
    });
  });

  it('sends an expired or unknown sign-in back with expired', async () => {
    const { orgId, dev } = await withMember();
    const { url } = await call(router.discord.startLink, {}, as(dev));
    const back = world.discord.authorize(url, DISCORD_USERS.ada);

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 11 * 60_000);

    expect(landing(await world.callback(orgId, back.search))).toMatchObject({ error: 'expired' });
    expect(
      landing(await world.callback(orgId, '?state=unknown-state-of-32-characters&code=x')),
    ).toMatchObject({ page: ACCOUNT_PAGE, error: 'expired' });
  });

  it('sends a sign-in back with not-set-up once linking was paused, and failed when Discord fails', async () => {
    const { admin, connection, dev } = await withMember();
    const { url } = await call(router.discord.startLink, {}, as(dev));

    await call(
      router.discord.setMemberLinking,
      { connectionId: connection.id, enabled: false },
      as(admin),
    );

    const paused = world.discord.authorize(url, DISCORD_USERS.ada);

    expect(landing(await world.callback(dev.orgId, paused.search))).toMatchObject({
      error: 'not-set-up',
    });

    await call(
      router.discord.setMemberLinking,
      { connectionId: connection.id, enabled: true },
      as(admin),
    );
    world.discord.fail('GET', /^\/users\/@me$/, 500);

    expect(landing(await world.signIn(dev, DISCORD_USERS.ada))).toMatchObject({
      error: 'failed',
    });
  });

  it('refuses to start while linking is off', async () => {
    const { orgId } = await world.connected();

    expect(
      await failure(
        call(router.discord.startLink, {}, as(memberOf(orgId, 'dev', [PERMISSIONS.teamView]))),
      ),
    ).toMatchObject({ code: 'BAD_REQUEST' });
  });

  it("unlinks the member's own account", async () => {
    const { dev } = await withMember();
    const { token } = landing(await world.signIn(dev, DISCORD_USERS.ada));

    await call(router.discord.confirmLink, { token: token ?? '' }, as(dev));

    expect(await call(router.discord.unlinkMine, {}, as(dev))).toEqual({ userId: 'dev' });
    expect(await call(router.discord.myAccount, {}, as(dev))).toMatchObject({ link: null });
  });

  it("keeps each organisation's links apart, and needs the view permission", async () => {
    const { dev } = await withMember();
    const { token } = landing(await world.signIn(dev, DISCORD_USERS.ada));
    const outsider = memberOf(newOrg(), 'dev', [PERMISSIONS.teamView]);
    const nobody = memberOf(dev.orgId, 'nobody', [PERMISSIONS.taskView]);

    expect(
      await failure(call(router.discord.confirmLink, { token: token ?? '' }, as(outsider))),
    ).toMatchObject({ code: 'BAD_REQUEST' });
    expect(await failure(call(router.discord.startLink, {}, as(outsider)))).toMatchObject({
      code: 'BAD_REQUEST',
    });

    await call(router.discord.confirmLink, { token: token ?? '' }, as(dev));

    expect(await call(router.discord.myAccount, {}, as(outsider))).toEqual({
      linkingEnabled: false,
      link: null,
    });
    expect(await call(router.discord.unlinkMine, {}, as(outsider))).toEqual({ userId: 'dev' });
    expect(await call(router.discord.myAccount, {}, as(dev))).toMatchObject({
      link: { discordUserId: '7001' },
    });

    expect(await failure(call(router.discord.startLink, {}, as(nobody)))).toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(await failure(call(router.discord.myAccount, {}, as(nobody)))).toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(await failure(call(router.discord.unlinkMine, {}, as(nobody)))).toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(
      await failure(call(router.discord.confirmLink, { token: 'x' }, as(nobody))),
    ).toMatchObject({ code: 'FORBIDDEN' });
  });
});
