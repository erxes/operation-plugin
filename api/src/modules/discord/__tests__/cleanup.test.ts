import { call } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { JOBS } from '#/jobNames.ts';
import { inOrder } from '#/lib/sequence.ts';
import { applyContactEvent } from '#/modules/contacts/contacts.ts';
import { router } from '#/router.ts';
import { people } from '#/test/core.ts';
import { COMPANY, type DiscordWorld, discordWorld, GENERAL } from '#/test/discordFlow.ts';
import { submitReport, UPDATES } from '#/test/discordInteractions.ts';
import { DISCORD_USERS } from '#/test/discordOAuth.ts';
import { as, delivered } from '#/test/helpers.ts';

let world: DiscordWorld;

/** Another company's channel. */
const SUPPORT = '204';

beforeAll(async () => {
  world = await discordWorld();
  people.members.set('admin', 'Ada Admin');
  people.companies.set('company-initech', 'Initech');
  world.discord.addChannel(SUPPORT, 'support');
});

afterAll(() => {
  world.server.close();
});

const REPORTER = DISCORD_USERS.mallory.id;

/** A request reported from `#updates` and accepted: its team card in `#general`, its thread in `#updates`. */
const reported = async (title: string) => {
  const org = await world.withCustomers();

  await world.interact(org.orgId, submitReport(UPDATES, { title }));

  const [confirmation] = world.discord.messagesIn(UPDATES).slice(-1);
  const [request] = (await call(router.triages.list, { teamId: org.team.id }, as(org.admin))).items;
  const id = request?.id ?? '';

  await call(router.triages.accept, { id }, as(org.admin));
  await world.runJobs(org.orgId);

  const card = world.discord
    .messagesIn(GENERAL)
    .find((message) => JSON.stringify(message.body).includes(title))?.id;

  return { ...org, id, card: card ?? '', confirmationId: confirmation?.id ?? '' };
};

describe('a deleted task', () => {
  it('loses its team card and tells its reporter, once even when the job runs twice', async () => {
    const org = await reported('Printer jams');
    const theirs = await reported('Their printer');
    const before = world.discord.messagesIn(UPDATES).length;

    await call(router.tasks.remove, { id: org.id }, as(org.admin));

    const jobs = (await world.takeJobs(org.orgId)).filter(
      (job) => job.name === JOBS.discordCleanup,
    );

    expect(jobs).toHaveLength(1);

    await inOrder([...jobs, ...jobs], (job) => world.runJob(org.orgId, job));

    expect(world.discord.message(org.card)).toBeUndefined();
    expect(
      world.discord
        .messagesIn(UPDATES)
        .slice(before)
        .map((each) => each.body),
    ).toEqual([
      expect.objectContaining({
        content: `<@${REPORTER}> 🗑 **C-1 · Printer jams** was removed by the team.`,
        allowed_mentions: { parse: [], users: [REPORTER] },
        message_reference: { message_id: org.confirmationId, fail_if_not_exists: false },
      }),
    ]);

    // Another organisation's card and thread stay.
    expect(world.discord.message(theirs.card)).toBeDefined();
    expect(await world.takeJobs(theirs.orgId)).toEqual([]);
  });

  it('queues nothing when it never reached Discord', async () => {
    const org = await world.connected();

    const task = await call(
      router.tasks.create,
      { teamId: org.team.id, name: 'Quiet' },
      as(org.admin),
    );

    await call(router.tasks.removeMany, { ids: [task.id] }, as(org.admin));

    expect(await world.takeJobs(org.orgId)).toEqual([]);
  });
});

describe('a deleted team', () => {
  it('takes its channels and customer channels with it, and its cards from Discord', async () => {
    const org = await reported('Team goes');
    const other = await reported('Other team stays');

    expect(await call(router.discord.report, { recordId: org.id }, as(org.admin))).not.toBeNull();

    await call(router.teams.remove, { id: org.team.id }, as(org.admin));
    await world.runJobs(org.orgId);

    expect(world.discord.message(org.card)).toBeUndefined();
    expect(await call(router.discord.report, { recordId: org.id }, as(org.admin))).toBeNull();
    expect(
      await call(router.discord.report, { recordId: other.id }, as(other.admin)),
    ).not.toBeNull();
    expect(await call(router.discord.teamChannels, {}, as(org.admin))).toEqual([]);
    expect(await call(router.discord.customerChannels, {}, as(org.admin))).toEqual([]);
    expect(await call(router.discord.teamChannels, {}, as(other.admin))).toHaveLength(1);
  });
});

/** `#updates` linked to Globex, `#support` to Initech. */
const twoCompanies = async () => {
  const org = await world.withCustomers();

  await call(
    router.discord.linkCustomerChannels,
    {
      connectionId: org.connection.id,
      channelIds: [SUPPORT],
      companyId: 'company-initech',
      teamId: org.team.id,
    },
    as(org.admin),
  );

  return org;
};

/** Each customer channel's company, by channel. */
const companiesOf = async (org: Awaited<ReturnType<typeof twoCompanies>>) =>
  Object.fromEntries(
    (await call(router.discord.customerChannels, {}, as(org.admin))).map((channel) => [
      channel.channelId,
      channel.companyId,
    ]),
  );

describe("a company's customer channels", () => {
  it('follow a merge to the company kept, both channels together, once', async () => {
    const org = await twoCompanies();
    const other = await twoCompanies();

    const merged = delivered(
      org.orgId,
      'core.company.merged',
      { type: 'company', id: COMPANY.id },
      {
        mergedIds: ['company-initech'],
      },
    );

    await applyContactEvent(merged);
    await applyContactEvent(merged);

    expect(await companiesOf(org)).toEqual({ [UPDATES]: COMPANY.id, [SUPPORT]: COMPANY.id });
    expect(await companiesOf(other)).toEqual({
      [UPDATES]: COMPANY.id,
      [SUPPORT]: 'company-initech',
    });
  });

  it('go when their company is deleted', async () => {
    const org = await twoCompanies();

    const removed = delivered(org.orgId, 'core.company.deleted', {
      type: 'company',
      id: 'company-initech',
    });

    await applyContactEvent(removed);
    await applyContactEvent(removed);

    expect(await companiesOf(org)).toEqual({ [UPDATES]: COMPANY.id });
  });
});
