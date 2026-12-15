import { call } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { signInteraction } from '#/test/discordApps.ts';
import { COMPANY, type DiscordWorld, discordWorld, GENERAL } from '#/test/discordFlow.ts';
import { PING, slash, submitReport, UPDATES } from '#/test/discordInteractions.ts';
import { CLIENT_SECRET, DISCORD_USERS } from '#/test/discordOAuth.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

let world: DiscordWorld;

beforeAll(async () => {
  world = await discordWorld();
});

afterAll(() => {
  world.server.close();
});

const NOT_LINKED = 'This channel is not linked to a company in erxes yet. Ask the team to link it.';

const now = () => String(Math.floor(Date.now() / 1000));

/** A description as erxes' editor loads it: blocks, each with an id and a type. */
const EditorBlocks = z.array(
  z.object({ id: z.string().min(1), type: z.string(), content: z.unknown() }),
);

describe("checking Discord's signature", () => {
  it('answers a signed PING with PONG, as JSON', async () => {
    const { orgId } = await world.withCustomers();

    expect(await world.interact(orgId, PING())).toEqual({ status: 200, answer: { type: 1 } });
  });

  it('refuses a bad, missing or stale signature, and an organisation with no such bot', async () => {
    const { orgId } = await world.withCustomers();
    const ping = PING();
    const body = JSON.stringify(ping);
    const stale = String(Number(now()) - 6 * 60);

    expect((await world.interact(orgId, ping, { signature: 'ab'.repeat(64) })).status).toBe(401);
    expect((await world.interact(orgId, ping, { signature: '' })).status).toBe(401);
    expect(
      (await world.interact(orgId, ping, { signature: signInteraction('9002', now(), body) }))
        .status,
    ).toBe(401);
    expect(
      (
        await world.interact(orgId, ping, {
          timestamp: stale,
          signature: signInteraction('9001', stale, body),
        })
      ).status,
    ).toBe(401);
    expect((await world.interact(newOrg(), ping)).status).toBe(401);
  });

  it('refuses a command from a server the organisation did not connect', async () => {
    const { orgId } = await world.withCustomers();

    const elsewhere = { ...slash(UPDATES, 'tasks'), guild_id: '999' };

    expect((await world.interact(orgId, elsewhere)).status).toBe(401);
  });
});

describe('/triage new', () => {
  it('answers privately outside a customer channel', async () => {
    const { orgId } = await world.withCustomers();

    const { answer } = await world.interact(orgId, slash(GENERAL, 'triage', 'new'));

    expect(answer).toEqual({
      type: 4,
      data: { content: NOT_LINKED, flags: 64, allowed_mentions: { parse: [] } },
    });
  });

  it('opens the report modal in a customer channel', async () => {
    const { orgId } = await world.withCustomers();

    const { answer } = await world.interact(orgId, slash(UPDATES, 'triage', 'new'));

    expect(answer).toMatchObject({
      type: 9,
      data: {
        custom_id: 'operation:triage-new',
        title: 'New triage',
        components: [
          { label: 'Title', component: { custom_id: 'title', required: true } },
          { label: 'Details', component: { custom_id: 'details', style: 2, required: false } },
          {
            label: 'Priority',
            component: {
              custom_id: 'priority',
              options: [
                { label: 'Critical' },
                { label: 'High' },
                { label: 'Medium' },
                { label: 'Minor' },
                { label: 'No priority' },
              ],
            },
          },
        ],
      },
    });
  });

  it("makes a request for the channel's team and company, with no member when the reporter is not linked", async () => {
    const { orgId, admin, team } = await world.withCustomers();
    const before = world.discord.messagesIn(UPDATES).length;

    const { answer } = await world.interact(
      orgId,
      submitReport(UPDATES, { title: 'Login *fails*', details: 'Step 1\nStep 2', priority: '2' }),
    );

    expect(answer).toEqual({
      type: 4,
      data: {
        content: `📥 <@${DISCORD_USERS.mallory.id}> reported **Login \\*fails\\*** · High priority\n-# Updates on this report will be posted here.`,
        allowed_mentions: { parse: [], users: [DISCORD_USERS.mallory.id] },
      },
    });

    const [request] = await call(router.triages.list, { teamId: team.id }, as(admin)).then(
      (page) => page.items,
    );

    expect(request).toMatchObject({
      name: 'Login *fails*',
      priority: 2,
      companyId: COMPANY.id,
      createdBy: null,
    });

    // One editor paragraph per line, each with the id the editor needs to load it.
    const paragraphs = EditorBlocks.parse(JSON.parse(request?.description ?? 'null'));

    expect(paragraphs.map(({ type, content }) => [type, content])).toEqual([
      ['paragraph', [{ type: 'text', text: 'Step 1', styles: {} }]],
      ['paragraph', [{ type: 'text', text: 'Step 2', styles: {} }]],
    ]);
    expect(new Set(paragraphs.map((block) => block.id)).size).toBe(2);
    expect(
      await call(router.discord.report, { recordId: request?.id ?? '' }, as(admin)),
    ).toMatchObject({
      discordUserId: DISCORD_USERS.mallory.id,
      username: 'mallory',
      displayName: 'Mal',
      channelId: UPDATES,
    });

    // The team still hears of it on its own channel.
    await world.runJobs(orgId);

    expect(world.discord.messagesIn(UPDATES).slice(before)).toHaveLength(1);
    expect(
      world.discord
        .messagesIn(GENERAL)
        .some((message) => JSON.stringify(message.body).includes('Login *fails*')),
    ).toBe(true);
  });

  it('attributes the request to the linked member', async () => {
    const { orgId, admin, team, connection } = await world.withCustomers();
    const dev = memberOf(orgId, 'dev', [PERMISSIONS.teamView]);

    await call(
      router.discord.setClientSecret,
      { connectionId: connection.id, clientSecret: CLIENT_SECRET },
      as(admin),
    );

    const back = await world.signIn(dev, DISCORD_USERS.ada);
    const token = new URL(back.headers.get('location') ?? '').searchParams.get('discordLink');

    await call(router.discord.confirmLink, { token: token ?? '' }, as(dev));
    await world.interact(
      orgId,
      submitReport(UPDATES, { title: 'Export is slow' }, DISCORD_USERS.ada),
    );

    const page = await call(router.triages.list, { teamId: team.id }, as(admin));

    expect(page.items[0]).toMatchObject({ name: 'Export is slow', createdBy: 'dev', priority: 0 });
  });

  it('makes a backlog task when the team takes no triage', async () => {
    const { orgId, admin, team } = await world.withCustomers({ triageEnabled: false });

    await world.interact(orgId, submitReport(UPDATES, { title: 'Billing page 500' }));

    const tasks = await call(router.tasks.list, { teamId: team.id }, as(admin));

    expect(tasks.items[0]).toMatchObject({
      name: 'Billing page 500',
      statusType: STATUS_TYPES.backlog,
      companyId: COMPANY.id,
    });
  });

  it('refuses a report with no title, and a tenth-plus report in an hour', async () => {
    const { orgId } = await world.withCustomers();

    const empty = await world.interact(orgId, submitReport(UPDATES, { title: '   ' }));

    expect(empty.answer?.data).toMatchObject({ flags: 64 });

    for (let index = 0; index < 10; index += 1) {
      await world.interact(
        orgId,
        submitReport(UPDATES, { title: `Report ${index}` }, DISCORD_USERS.dev),
      );
    }

    const limited = await world.interact(
      orgId,
      submitReport(UPDATES, { title: 'One more' }, DISCORD_USERS.dev),
    );

    expect(limited.answer?.data).toMatchObject({
      content: 'You reported many issues in the last hour. Try again later.',
      flags: 64,
    });
  });
});

describe('discord.report', () => {
  it('is null for a record nobody reported, and hidden from another organisation', async () => {
    const { orgId, admin, team } = await world.withCustomers();

    await world.interact(orgId, submitReport(UPDATES, { title: 'Hidden' }));

    const page = await call(router.triages.list, { teamId: team.id }, as(admin));
    const recordId = page.items[0]?.id ?? '';
    const outsider = memberOf(newOrg(), 'outsider');

    expect(await call(router.discord.report, { recordId }, as(outsider))).toBeNull();
    expect(await call(router.discord.report, { recordId: 'nope' }, as(admin))).toBeNull();
  });

  it('needs the task view permission', async () => {
    const member = memberOf(newOrg(), 'm', []);

    await expect(call(router.discord.report, { recordId: 'x' }, as(member))).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
