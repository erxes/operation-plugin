import { call } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { JOBS } from '#/jobNames.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { inOrder } from '#/lib/sequence.ts';
import { router } from '#/router.ts';
import { people } from '#/test/core.ts';
import { type DiscordWorld, discordWorld, GENERAL, WEB_ORIGIN } from '#/test/discordFlow.ts';
import { as } from '#/test/helpers.ts';
import { z } from 'zod';

let world: DiscordWorld;

beforeAll(async () => {
  world = await discordWorld();
  people.members.set('admin', 'Ada Admin');
  people.members.set('dev', 'Dev Person');
  people.customers.set('cust-1', { firstName: 'Bat', lastName: 'Dorj' });
  people.companies.set('comp-1', 'Acme LLC');
});

afterAll(() => {
  world.server.close();
});

const Embed = z
  .object({
    fields: z.array(z.object({ name: z.string(), value: z.string(), inline: z.boolean() })),
  })
  .loose();

/** The card's embed in a posted message. */
const embedOf = (body: Record<string, unknown> | undefined) =>
  z.object({ embeds: z.array(Embed) }).safeParse(body).data?.embeds[0];

const discordJobs = async (orgId: string) =>
  (await world.takeJobs(orgId)).filter((job) => job.name === JOBS.discordDeliver);

/** A connected organisation with a new request, its card posted. */
const requested = async () => {
  const org = await world.connected();

  const triage = await call(
    router.triages.create,
    {
      teamId: org.team.id,
      name: 'Login *broken*',
      description: 'It fails',
      customerId: 'cust-1',
      companyId: 'comp-1',
    },
    as(org.admin),
  );

  await world.runJobs(org.orgId);

  return { ...org, triage };
};

describe("a team's Discord channel", () => {
  it("posts a new request's card, with its team, customer, company and link", async () => {
    const before = world.discord.messagesIn(GENERAL).length;
    const { triage, team } = await requested();
    const posted = world.discord.messagesIn(GENERAL).slice(before);

    expect(posted).toHaveLength(1);

    const card = embedOf(posted[0]?.body);

    expect(card).toMatchObject({
      author: { name: 'Core · erxes Operation' },
      title: 'Request #1 · Login *broken*',
      url: `${WEB_ORIGIN}/operation/team/${team.id}/triage/${triage.id}`,
      description: 'It fails',
      fields: [
        { name: 'Status', value: 'Triage' },
        { name: 'Priority', value: 'No priority' },
        { name: 'Customer', value: 'Bat Dorj' },
        { name: 'Company', value: 'Acme LLC' },
      ],
      footer: { text: 'New request from Ada Admin' },
    });
    expect(posted[0]?.body).toMatchObject({
      components: [{ components: [{ label: 'Open in erxes' }] }],
      allowed_mentions: { parse: [] },
    });
  });

  it('edits the card as the request becomes a task, is assigned and completed, replying each time', async () => {
    const { orgId, admin, team, triage } = await requested();
    const [card] = world.discord.messagesIn(GENERAL).slice(-1);

    await call(router.triages.accept, { id: triage.id }, as(admin));
    await call(router.tasks.update, { id: triage.id, assigneeId: 'dev' }, as(admin));
    await world.runJobs(orgId);

    const [done] = await call(
      router.statuses.list,
      { teamId: team.id, type: STATUS_TYPES.completed },
      as(admin),
    );

    await call(router.tasks.update, { id: triage.id, statusId: done?.id }, as(admin));
    await world.runJobs(orgId);

    const replies = world.discord
      .messagesIn(GENERAL)
      .filter((message) => message.body.message_reference !== undefined)
      .filter((message) => JSON.stringify(message.body).includes(card?.id ?? '-'));

    expect(replies.map((reply) => reply.body.content)).toEqual([
      '✅ **Ada Admin** accepted the request as a task',
      '👤 **Ada Admin** assigned the task to **Dev Person**',
      '🎉 **Ada Admin** completed the task',
    ]);

    const edited = embedOf(world.discord.message(card?.id ?? '')?.body);

    expect(edited).toMatchObject({
      title: 'C-1 · Login *broken*',
      url: `${WEB_ORIGIN}/operation/tasks/${triage.id}`,
      color: 0x10_b9_81,
    });
    expect(edited?.fields).toContainEqual({ name: 'Assignee', value: 'Dev Person', inline: true });
  });

  it('quotes why a request was declined', async () => {
    const { orgId, admin, triage } = await requested();
    const [card] = world.discord.messagesIn(GENERAL).slice(-1);

    await call(router.triages.decline, { id: triage.id, reason: 'Not a bug' }, as(admin));
    await world.runJobs(orgId);

    expect(world.discord.messagesIn(GENERAL).at(-1)?.body.content).toBe(
      '⛔ **Ada Admin** declined the request\n> Not a bug',
    );
    const fields = embedOf(world.discord.message(card?.id ?? '')?.body)?.fields;

    expect(fields).toContainEqual({ name: 'Status', value: 'Declined', inline: true });
    expect(fields).toContainEqual({ name: 'Reason', value: '> Not a bug', inline: false });
  });

  it('changes nothing when a job runs twice', async () => {
    const { orgId, admin, triage } = await requested();
    const before = world.discord.messagesIn(GENERAL).length;

    await call(router.triages.accept, { id: triage.id }, as(admin));

    const jobs = await discordJobs(orgId);

    expect(jobs).toHaveLength(1);

    await inOrder([...jobs, ...jobs], (job) => world.runJob(orgId, job));

    // One reply; the card was edited, not posted again.
    expect(world.discord.messagesIn(GENERAL).length - before).toBe(1);
  });

  it('posts a card once when its first job runs twice', async () => {
    const { orgId, admin, team } = await world.connected();
    const before = world.discord.messagesIn(GENERAL).length;

    await call(router.triages.create, { teamId: team.id, name: 'Twice' }, as(admin));

    const jobs = await discordJobs(orgId);

    await inOrder([...jobs, ...jobs], (job) => world.runJob(orgId, job));

    expect(world.discord.messagesIn(GENERAL).length - before).toBe(1);
  });

  it('queues nothing for a team without channels, or for events its channels skip', async () => {
    const { orgId, admin, team, connection } = await world.connected();

    const quiet = await call(
      router.teams.create,
      { name: 'Quiet', triageEnabled: true },
      as(admin),
    );

    await call(router.triages.create, { teamId: quiet.id, name: 'Nobody hears' }, as(admin));

    expect(await discordJobs(orgId)).toEqual([]);

    await call(
      router.discord.saveTeamChannel,
      {
        teamId: quiet.id,
        connectionId: connection.id,
        channelId: '202',
        events: ['taskCompleted'],
      },
      as(admin),
    );
    await call(router.triages.create, { teamId: quiet.id, name: 'Still nobody' }, as(admin));
    await call(router.triages.create, { teamId: team.id, name: 'Heard' }, as(admin));

    expect((await discordJobs(orgId)).map((job) => job.payload)).toMatchObject([
      { event: 'triageCreated' },
    ]);
  });

  it('posts the card again when it was deleted in Discord', async () => {
    const { orgId, admin, triage } = await requested();
    const [card] = world.discord.messagesIn(GENERAL).slice(-1);

    world.discord.fail('PATCH', new RegExp(`/messages/${card?.id ?? ''}$`), 404, 10_008);
    await call(router.triages.accept, { id: triage.id }, as(admin));
    await world.runJobs(orgId);

    expect(embedOf(world.discord.messagesIn(GENERAL).at(-1)?.body)).toMatchObject({
      title: 'C-1 · Login *broken*',
    });
  });

  it('deletes the card of a record deleted before its job ran', async () => {
    const { orgId, admin, triage } = await requested();
    const [card] = world.discord.messagesIn(GENERAL).slice(-1);

    await call(router.triages.accept, { id: triage.id }, as(admin));
    await call(router.tasks.remove, { id: triage.id }, as(admin));
    await world.runJobs(orgId);

    expect(world.discord.message(card?.id ?? '')).toBeUndefined();
  });
});

describe('new tasks with an assignee', () => {
  it('queue the assignment for Discord when made one by one', async () => {
    const { orgId, admin, team } = await world.connected();

    await call(
      router.tasks.create,
      { teamId: team.id, name: 'By hand', assigneeId: 'dev' },
      as(admin),
    );

    expect((await discordJobs(orgId)).map((job) => job.payload)).toMatchObject([
      { event: 'taskAssigned', assigneeId: 'dev' },
    ]);
  });

  it('queue nothing for Discord when imported', async () => {
    const { orgId, admin, team } = await world.connected();

    const imported = await call(
      router.tasks.import,
      {
        teamId: team.id,
        rows: [
          { line: 2, name: 'First', assigneeId: 'dev' },
          { line: 3, name: 'Second', assigneeId: 'admin' },
        ],
      },
      as(admin),
    );

    expect(imported.created).toBe(2);
    expect(await discordJobs(orgId)).toEqual([]);
  });
});

describe('when Discord refuses', () => {
  it('keeps why on the channel when the bot lost access, without retrying', async () => {
    const { orgId, admin, team } = await world.connected();

    world.discord.fail('POST', /^\/channels\/201\/messages$/, 403, 50_001);
    await call(router.triages.create, { teamId: team.id, name: 'Hidden' }, as(admin));
    await world.runJobs(orgId);

    expect(await call(router.discord.teamChannels, { teamId: team.id }, as(admin))).toMatchObject([
      { lastError: "The bot can't post in this channel. Check its permissions in Discord." },
    ]);
  });

  it('breaks the connection on a refused token, and posts nothing more', async () => {
    const { orgId, admin, team } = await world.connected();
    const before = world.discord.messagesIn(GENERAL).length;

    world.discord.fail('POST', /^\/channels\/201\/messages$/, 401);
    await call(router.triages.create, { teamId: team.id, name: 'One' }, as(admin));
    await world.runJobs(orgId);
    await call(router.triages.create, { teamId: team.id, name: 'Two' }, as(admin));
    await world.runJobs(orgId);

    expect(await call(router.discord.connections, {}, as(admin))).toMatchObject([
      { status: 'broken', statusReason: 'Discord refused the bot token. Update the token.' },
    ]);
    expect(world.discord.messagesIn(GENERAL).length).toBe(before);
  });

  it('asks core to retry when Discord rate limits, then posts once', async () => {
    const { orgId, admin, team } = await world.connected();
    const before = world.discord.messagesIn(GENERAL).length;

    world.discord.fail('POST', /^\/channels\/201\/messages$/, 429);
    await call(router.triages.create, { teamId: team.id, name: 'Later' }, as(admin));

    const [job] = await discordJobs(orgId);

    if (!job) throw new Error('No Discord job queued');

    expect((await world.attemptJob(orgId, job)).status).toBe(500);
    expect((await world.attemptJob(orgId, job)).status).toBe(204);
    expect(world.discord.messagesIn(GENERAL).length - before).toBe(1);
  });
});

describe('a delivery', () => {
  it('ends when its channel was removed while it posted', async () => {
    const { orgId, admin, team, channel } = await world.connected();
    const before = world.discord.messagesIn(GENERAL).length;

    await call(router.triages.create, { teamId: team.id, name: 'Gone midway' }, as(admin));

    const [job] = await discordJobs(orgId);

    if (!job) throw new Error('No Discord job queued');

    world.discord.intercept('POST', /^\/channels\/201\/messages$/, async () => {
      await call(router.discord.removeTeamChannel, { id: channel.id }, as(admin));

      return undefined;
    });

    expect((await world.attemptJob(orgId, job)).status).toBe(204);
    expect(world.discord.messagesIn(GENERAL).length - before).toBe(1);
    expect(await call(router.discord.teamChannels, { teamId: team.id }, as(admin))).toEqual([]);
  });

  it("keeps an answer it can't read as the channel's error, without retrying", async () => {
    const { orgId, admin, team } = await world.connected();

    await call(router.triages.create, { teamId: team.id, name: 'Garbled' }, as(admin));

    const [job] = await discordJobs(orgId);

    if (!job) throw new Error('No Discord job queued');

    world.discord.intercept('POST', /^\/channels\/201\/messages$/, () =>
      Promise.resolve(Response.json({ unexpected: true })),
    );

    expect((await world.attemptJob(orgId, job)).status).toBe(204);

    const [saved] = await call(router.discord.teamChannels, { teamId: team.id }, as(admin));

    expect(saved?.lastError).toContain('id');
  });
});
