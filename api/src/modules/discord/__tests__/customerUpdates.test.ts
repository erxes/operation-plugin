import { call } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { people } from '#/test/core.ts';
import { COMPANY, type DiscordWorld, discordWorld, GENERAL } from '#/test/discordFlow.ts';
import { submitReport, UPDATES } from '#/test/discordInteractions.ts';
import { DISCORD_USERS } from '#/test/discordOAuth.ts';
import { as } from '#/test/helpers.ts';

let world: DiscordWorld;

beforeAll(async () => {
  world = await discordWorld();
  people.members.set('admin', 'Ada Admin');
  people.members.set('dev', 'Dev Person');
});

afterAll(() => {
  world.server.close();
});

const REPORTER = DISCORD_USERS.mallory.id;

/** A customer channel with a report sent from it, its confirmation's id kept by the job. */
const reported = async () => {
  const org = await world.withCustomers();

  await world.interact(org.orgId, submitReport(UPDATES, { title: 'Login *fails*' }));

  const [confirmation] = world.discord.messagesIn(UPDATES).slice(-1);
  const page = await call(router.triages.list, { teamId: org.team.id }, as(org.admin));

  await world.runJobs(org.orgId);

  return { ...org, confirmationId: confirmation?.id ?? '', recordId: page.items[0]?.id ?? '' };
};

/** What was replied in the customer channel since `count` messages. */
const repliesSince = (count: number) =>
  world.discord
    .messagesIn(UPDATES)
    .slice(count)
    .map((message) => message.body);

describe("a reported record's thread", () => {
  it('replies to the confirmation as the request is accepted, assigned and completed, mentioning the reporter', async () => {
    const { orgId, admin, team, recordId, confirmationId } = await reported();
    const before = world.discord.messagesIn(UPDATES).length;
    const teamCards = world.discord.messagesIn(GENERAL).length;

    await call(router.triages.accept, { id: recordId }, as(admin));
    await call(router.tasks.update, { id: recordId, assigneeId: 'dev' }, as(admin));
    await world.runJobs(orgId);

    const [done] = await call(
      router.statuses.list,
      { teamId: team.id, type: STATUS_TYPES.completed },
      as(admin),
    );

    await call(router.tasks.update, { id: recordId, statusId: done?.id }, as(admin));
    await world.runJobs(orgId);

    const replies = repliesSince(before);

    expect(replies.map((reply) => reply.content)).toEqual([
      `<@${REPORTER}> ✅ Your report **Login \\*fails\\*** was accepted as **C-1**.`,
      `<@${REPORTER}> 👤 **C-1 · Login \\*fails\\*** is now handled by **Dev Person**.`,
      `<@${REPORTER}> 🎉 **C-1 · Login \\*fails\\*** is done.`,
    ]);

    for (const reply of replies) {
      expect(reply).toMatchObject({
        allowed_mentions: { parse: [], users: [REPORTER] },
        message_reference: { message_id: confirmationId },
      });
    }

    // The team's channel keeps its card and replies as before.
    expect(world.discord.messagesIn(GENERAL).length).toBeGreaterThan(teamCards);
  });

  it('says why a request was declined', async () => {
    const { orgId, admin, recordId } = await reported();
    const before = world.discord.messagesIn(UPDATES).length;

    await call(router.triages.decline, { id: recordId, reason: 'Works as *designed*' }, as(admin));
    await world.runJobs(orgId);

    expect(repliesSince(before).map((reply) => reply.content)).toEqual([
      `<@${REPORTER}> ⛔ Your report **Login \\*fails\\*** was declined.\n> Works as \\*designed\\*`,
    ]);
  });

  it('posts nothing for a record nobody reported, and repeats nothing when a job runs twice', async () => {
    const { orgId, admin, team, recordId } = await reported();
    const before = world.discord.messagesIn(UPDATES).length;

    const other = await call(
      router.triages.create,
      { teamId: team.id, name: 'Internal', companyId: COMPANY.id },
      as(admin),
    );

    await call(router.triages.decline, { id: other.id, reason: 'No' }, as(admin));
    await call(router.triages.decline, { id: recordId, reason: 'Duplicate' }, as(admin));

    const jobs = await world.takeJobs(orgId);

    for (const job of jobs) {
      await world.runJob(orgId, job);
      await world.runJob(orgId, job);
    }

    expect(repliesSince(before)).toHaveLength(1);
  });

  it("a report from before its thread gets one at its next update; a new company's channel hears nothing", async () => {
    const { orgId, admin, recordId, customerChannel, connection, team } = await reported();

    // Unlinking the channel removes its threads; linking it again finds the report's channel.
    await call(router.discord.removeCustomerChannel, { id: customerChannel.id }, as(admin));
    await call(
      router.discord.linkCustomerChannels,
      {
        connectionId: connection.id,
        channelIds: [UPDATES],
        companyId: COMPANY.id,
        teamId: team.id,
      },
      as(admin),
    );

    const before = world.discord.messagesIn(UPDATES).length;

    await call(router.triages.accept, { id: recordId }, as(admin));
    await world.runJobs(orgId);

    const [reply] = repliesSince(before);

    expect(reply?.content).toBe(
      `<@${REPORTER}> ✅ Your report **Login \\*fails\\*** was accepted as **C-1**.`,
    );
    expect(reply?.message_reference).toBeUndefined();

    // Pointed at another company, the channel no longer hears of this company's report.
    const [linked] = await call(router.discord.customerChannels, {}, as(admin));

    people.companies.set('company-other', 'Other');
    await call(
      router.discord.saveCustomerChannel,
      { id: linked?.id ?? '', companyId: 'company-other', teamId: team.id },
      as(admin),
    );
    await call(router.tasks.update, { id: recordId, assigneeId: 'dev' }, as(admin));
    await world.runJobs(orgId);

    expect(repliesSince(before)).toHaveLength(1);
  });
});
