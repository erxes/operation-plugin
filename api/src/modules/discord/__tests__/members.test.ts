import { call, ORPCError } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { EVENTS, PERMISSIONS } from '#/core.ts';
import { router } from '#/router.ts';
import { DISCORD_USERS, type FakeDiscordUser } from '#/test/discordOAuth.ts';
import { type DiscordWorld, discordWorld } from '#/test/discordFlow.ts';
import { as, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';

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

/** `userId` links `user`, the way a member does it. */
const link = async (orgId: string, userId: string, user: FakeDiscordUser) => {
  const member = memberOf(orgId, userId, [PERMISSIONS.teamView]);
  const back = await world.signIn(member, user);
  const token = new URL(back.headers.get('location') ?? '').searchParams.get('discordLink') ?? '';

  return call(router.discord.confirmLink, { token }, as(member));
};

/** Linking on, and a team of the admin, `dev` (linked, in the server), `ops` (linked, not in it) and `new` (not linked). */
const team = async () => {
  const org = await world.linking();

  await call(
    router.teams.addMembers,
    { id: org.team.id, memberIds: ['dev', 'ops', 'new'] },
    as(org.admin),
  );
  world.discord.join(DISCORD_USERS.ada);
  await link(org.orgId, 'dev', DISCORD_USERS.ada);
  await link(org.orgId, 'ops', DISCORD_USERS.mallory);

  return org;
};

describe("a team's members on Discord", () => {
  it('lists each member with their account and whether they are in the server', async () => {
    const { admin, team: core } = await team();

    const listed = await call(router.discord.teamMembers, { teamId: core.id }, as(admin));

    expect(listed.linkingEnabled).toBe(true);
    expect(
      listed.members.map((each) => [each.userId, each.link?.username ?? null, each.inServer]),
    ).toEqual([
      ['admin', null, null],
      ['dev', 'ada', true],
      ['new', null, null],
      ['ops', 'mallory', false],
    ]);
  });

  it('unlinks a member', async () => {
    const { admin, team: core } = await team();

    expect(await call(router.discord.unlinkMember, { userId: 'ops' }, as(admin))).toEqual({
      userId: 'ops',
    });

    const listed = await call(router.discord.teamMembers, { teamId: core.id }, as(admin));

    expect(listed.members.find((each) => each.userId === 'ops')?.link).toBeNull();
    expect(await codeOf(call(router.discord.unlinkMember, { userId: 'ops' }, as(admin)))).toBe(
      'NOT_FOUND',
    );
  });

  it('reminds a member who has not linked an account, with a link to their account page', async () => {
    const { orgId, admin } = await team();

    expect(await call(router.discord.remindMember, { userId: 'new' }, as(admin))).toEqual({
      userId: 'new',
    });
    expect(await eventsOf(orgId, EVENTS.discordLinkRequested)).toMatchObject([
      {
        payload: { userId: 'new' },
        notify: {
          userIds: ['new'],
          title: 'Link your Discord account',
          link: '/operation/settings/discord?tab=account',
        },
      },
    ]);
    expect(await codeOf(call(router.discord.remindMember, { userId: 'dev' }, as(admin)))).toBe(
      'BAD_REQUEST',
    );
    expect(await codeOf(call(router.discord.remindMember, { userId: 'stranger' }, as(admin)))).toBe(
      'NOT_FOUND',
    );
  });

  it('refuses to remind while linking is off', async () => {
    const { admin, team: core } = await world.connected();

    await call(router.teams.addMembers, { id: core.id, memberIds: ['new'] }, as(admin));

    expect(await codeOf(call(router.discord.remindMember, { userId: 'new' }, as(admin)))).toBe(
      'BAD_REQUEST',
    );
    expect(await call(router.discord.teamMembers, { teamId: core.id }, as(admin))).toMatchObject({
      linkingEnabled: false,
    });
  });

  it("can't reach another organisation's team, nor without the permission", async () => {
    const { orgId, team: core } = await team();
    const outsider = memberOf(newOrg(), 'outsider');
    const viewer = memberOf(orgId, 'dev', [PERMISSIONS.teamView]);

    expect(await codeOf(call(router.discord.teamMembers, { teamId: core.id }, as(outsider)))).toBe(
      'NOT_FOUND',
    );
    expect(await codeOf(call(router.discord.unlinkMember, { userId: 'dev' }, as(outsider)))).toBe(
      'NOT_FOUND',
    );
    expect(await codeOf(call(router.discord.remindMember, { userId: 'new' }, as(outsider)))).toBe(
      'NOT_FOUND',
    );

    expect(await codeOf(call(router.discord.teamMembers, { teamId: core.id }, as(viewer)))).toBe(
      'FORBIDDEN',
    );
    expect(await codeOf(call(router.discord.unlinkMember, { userId: 'ops' }, as(viewer)))).toBe(
      'FORBIDDEN',
    );
    expect(await codeOf(call(router.discord.remindMember, { userId: 'new' }, as(viewer)))).toBe(
      'FORBIDDEN',
    );
  });
});
