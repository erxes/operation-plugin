import { call } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { router } from '#/router.ts';
import { people } from '#/test/core.ts';
import { DISCORD_USERS, type FakeDiscordUser } from '#/test/discordOAuth.ts';
import { type DiscordWorld, discordWorld, GENERAL, WEB_ORIGIN } from '#/test/discordFlow.ts';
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

type Org = Awaited<ReturnType<DiscordWorld['connected']>>;

/** Hands a task the admin took on to `dev` and runs the jobs: the reply to its card in `#general`. */
const assignReply = async ({ orgId, admin, team }: Org) => {
  const task = await call(
    router.tasks.create,
    { teamId: team.id, name: 'Ship it', assigneeId: 'admin' },
    as(admin),
  );

  await world.runJobs(orgId);
  await call(router.tasks.update, { id: task.id, assigneeId: 'dev' }, as(admin));
  await world.runJobs(orgId);

  return world.discord.messagesIn(GENERAL).at(-1)?.body;
};

/** Creates a task assigned to `assigneeId` and runs the jobs: what it posted in `#general`. */
const createdFor = async ({ orgId, admin, team }: Org, assigneeId: string) => {
  const before = world.discord.messagesIn(GENERAL).length;

  await call(router.tasks.create, { teamId: team.id, name: 'Ship it', assigneeId }, as(admin));
  await world.runJobs(orgId);

  return world.discord.messagesIn(GENERAL).slice(before);
};

/** `dev` links the Discord account `user`; the fake server has only the accounts that joined it. */
const linkDev = async (orgId: string, user: FakeDiscordUser) => {
  const dev = memberOf(orgId, 'dev', [PERMISSIONS.teamView]);
  const back = await world.signIn(dev, user);
  const token = new URL(back.headers.get('location') ?? '').searchParams.get('discordLink') ?? '';

  await call(router.discord.confirmLink, { token }, as(dev));
};

describe("an assignment's reply in Discord", () => {
  it('mentions a linked assignee who is in the server, and pings only them', async () => {
    const org = await world.linking();

    world.discord.join(DISCORD_USERS.ada);
    await linkDev(org.orgId, DISCORD_USERS.ada);

    expect(await assignReply(org)).toMatchObject({
      content: `👤 **Ada Admin** assigned the task to <@${DISCORD_USERS.ada.id}>`,
      allowed_mentions: { parse: [], users: [DISCORD_USERS.ada.id] },
    });
  });

  it('names a linked assignee who is not in the server, without a ping', async () => {
    const org = await world.linking();

    await linkDev(org.orgId, DISCORD_USERS.mallory);

    const reply = await assignReply(org);

    expect(reply).toMatchObject({
      content: '👤 **Ada Admin** assigned the task to **Dev Person**',
      allowed_mentions: { parse: [] },
    });
    expect(reply).not.toHaveProperty('components');
  });

  it('asks an assignee with no linked account to link one while linking is on', async () => {
    const org = await world.linking();

    expect(await assignReply(org)).toMatchObject({
      content:
        "👤 **Ada Admin** assigned the task to **Dev Person**\nDev Person has not linked a Discord account yet, so Discord can't mention them.",
      allowed_mentions: { parse: [] },
      components: [
        {
          components: [
            {
              label: 'Link Discord account',
              url: `${WEB_ORIGIN}/operation/settings/discord?tab=account`,
            },
          ],
        },
      ],
    });
  });

  it('says nothing of linking while it is off', async () => {
    const org = await world.connected();
    const reply = await assignReply(org);

    expect(reply).toMatchObject({
      content: '👤 **Ada Admin** assigned the task to **Dev Person**',
    });
    expect(reply).not.toHaveProperty('components');
  });

  it("mentions a linked assignee when the assignment posts the task's first card", async () => {
    const org = await world.linking();

    world.discord.join(DISCORD_USERS.ada);
    await linkDev(org.orgId, DISCORD_USERS.ada);

    const [card, reply, ...rest] = await createdFor(org, 'dev');

    expect(rest).toEqual([]);
    expect(card?.body).not.toHaveProperty('content');
    expect(reply?.body).toMatchObject({
      content: `👤 **Ada Admin** assigned the task to <@${DISCORD_USERS.ada.id}>`,
      allowed_mentions: { parse: [], users: [DISCORD_USERS.ada.id] },
      message_reference: { message_id: card?.id },
    });
  });

  it('asks an unlinked assignee to link an account under the first card', async () => {
    const org = await world.linking();
    const [card, reply, ...rest] = await createdFor(org, 'dev');

    expect(rest).toEqual([]);
    expect(reply?.body).toMatchObject({
      components: [{ components: [{ label: 'Link Discord account' }] }],
      message_reference: { message_id: card?.id },
    });
  });

  it("posts a first card alone when its assignee can't be mentioned or asked to link", async () => {
    const org = await world.connected();

    expect(await createdFor(org, 'dev')).toHaveLength(1);
  });
});
