import type { PluginMember } from '@erxes/plugin-sdk';
import { call } from '@orpc/server';
import { DISCORD_EVENTS } from '#/db/discord.ts';
import { JOBS } from '#/jobNames.ts';
import { router } from '#/router.ts';
import { type Api, type Queued, attemptJob, runJob, runJobs, startApi, takeJobs } from './api.ts';
import { BOT_TOKEN, fakeDiscord, GUILD } from './discord.ts';
import { people } from './core.ts';
import { type FakeInteraction, interact, UPDATES } from './discordInteractions.ts';
import { CLIENT_SECRET, type FakeDiscordUser } from './discordOAuth.ts';
import { as, memberOf, newOrg } from './helpers.ts';

// The Discord tests' world: the API on a port, a fake core and a fake Discord, and an organisation
// whose team posts every event to `#general`, connected the way a member connects one.

export const WEB_ORIGIN = 'https://acme.erxes.io';

/** `#general` in the fake server. */
export const GENERAL = '201';

/** A new organisation with a team (`Core`) posting every event to `#general`. */
const connected = async () => {
  const orgId = newOrg();
  const admin = memberOf(orgId, 'admin');
  const team = await call(router.teams.create, { name: 'Core', triageEnabled: true }, as(admin));

  const connection = await call(
    router.discord.connect,
    { token: BOT_TOKEN, guildId: GUILD.id, webOrigin: WEB_ORIGIN },
    as(admin),
  );

  const channel = await call(
    router.discord.saveTeamChannel,
    {
      teamId: team.id,
      connectionId: connection.id,
      channelId: GENERAL,
      events: [...DISCORD_EVENTS],
    },
    as(admin),
  );

  return { orgId, admin, team, connection, channel };
};

/** `connected`, with member linking on: the application's client secret is saved. */
const linking = async () => {
  const org = await connected();

  await call(
    router.discord.setClientSecret,
    { connectionId: org.connection.id, clientSecret: CLIENT_SECRET },
    as(org.admin),
  );

  return org;
};

/** The company the tests link `#updates` to. */
export const COMPANY = { id: 'company-globex', name: 'Globex' };

/**
 * `connected`, with `#updates` linked to `COMPANY` and the team (`triageEnabled` as given): the
 * channel its people report from.
 */
const withCustomers = async (team: { triageEnabled: boolean } = { triageEnabled: true }) => {
  const org = await connected();

  people.companies.set(COMPANY.id, COMPANY.name);

  if (!team.triageEnabled) {
    await call(router.teams.update, { id: org.team.id, triageEnabled: false }, as(org.admin));
  }

  const [customerChannel] = await call(
    router.discord.linkCustomerChannels,
    {
      connectionId: org.connection.id,
      channelIds: [UPDATES],
      companyId: COMPANY.id,
      teamId: org.team.id,
    },
    as(org.admin),
  );

  if (!customerChannel) throw new Error('the customer channel was not linked');

  return { ...org, customerChannel };
};

/** Discord's callback at the organisation's address, as core forwards it; `search` is its query. */
const oauthCallback = async (api: Api, orgId: string, search: string) =>
  fetch(`${api.base}/api/public/discord/oauth${search}`, {
    redirect: 'manual',
    headers: { authorization: `Bearer ${await api.core.publicCall(orgId)}` },
  });

export const discordWorld = async () => {
  const { server, api } = await startApi();
  const discord = fakeDiscord();
  const callback = (orgId: string, search: string) => oauthCallback(api, orgId, search);

  /**
   * `member` signs in on Discord as `user` (or cancels) and Discord sends them back: the answer
   * erxes gives the browser.
   */
  const signIn = async (member: PluginMember, user: FakeDiscordUser | 'cancel') => {
    const { url } = await call(router.discord.startLink, {}, as(member));

    return callback(member.orgId, discord.authorize(url, user).search);
  };

  return {
    discord,
    server,
    /** The API and its fake core, for another fake service's helpers (`githubFlow.ts`). */
    api,
    callback,
    signIn,
    connected,
    linking,
    withCustomers,
    /** Discord sends `interaction` to the organisation, signed unless `signing` says otherwise. */
    interact: (
      orgId: string,
      interaction: FakeInteraction,
      signing: { timestamp?: string; signature?: string } = {},
    ) => interact(api, orgId, interaction, { ...signing, respond: discord.respond }),
    takeJobs,
    /** Takes the organisation's queued jobs, keeping the `discord.deliver` ones. */
    takeDeliveries: async (orgId: string) =>
      (await takeJobs(orgId)).filter((job) => job.name === JOBS.discordDeliver),
    runJobs: (orgId: string) => runJobs(api, orgId),
    runJob: (orgId: string, job: Queued) => runJob(api, orgId, job),
    attemptJob: (orgId: string, job: Queued) => attemptJob(api, orgId, job),
  };
};

export type DiscordWorld = Awaited<ReturnType<typeof discordWorld>>;
