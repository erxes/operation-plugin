import { call } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { DISCORD_EVENTS } from '#/db/discord.ts';
import { router } from '#/router.ts';
import { people } from '#/test/core.ts';
import { COMPANY, type DiscordWorld, discordWorld, GENERAL } from '#/test/discordFlow.ts';
import { UPDATES } from '#/test/discordInteractions.ts';
import { as, failure } from '#/test/helpers.ts';

// A channel is a team's or a company's, never both: team cards must never reach a customer.

const TEAM_POSTS_HERE =
  'A team posts its cards to this channel. Choose another channel, or remove it from the team first.';

const COMPANY_LINKED =
  'This channel is linked to a company: team cards must not reach customers. Choose another channel.';

/** The fake server's channel list: the API reads it before it saves either side. */
const CHANNEL_LIST = /^\/guilds\/\d+\/channels$/;

let world: DiscordWorld;

beforeAll(async () => {
  world = await discordWorld();
  people.companies.set(COMPANY.id, COMPANY.name);
});

afterAll(() => {
  world.server.close();
});

type Org = Awaited<ReturnType<DiscordWorld['connected']>>;

const linkUpdates = ({ admin, connection, team }: Org) =>
  call(
    router.discord.linkCustomerChannels,
    { connectionId: connection.id, channelIds: [UPDATES], companyId: COMPANY.id, teamId: team.id },
    as(admin),
  );

const postToUpdates = ({ admin, connection, team }: Org) =>
  call(
    router.discord.saveTeamChannel,
    {
      teamId: team.id,
      connectionId: connection.id,
      channelId: UPDATES,
      events: [...DISCORD_EVENTS],
    },
    as(admin),
  );

describe("a team's channel and a customer channel", () => {
  it('refuses a channel the other side has', async () => {
    const org = await world.withCustomers();

    expect(
      await failure(
        call(
          router.discord.linkCustomerChannels,
          {
            connectionId: org.connection.id,
            channelIds: [GENERAL],
            companyId: COMPANY.id,
            teamId: org.team.id,
          },
          as(org.admin),
        ),
      ),
    ).toEqual({ code: 'BAD_REQUEST', message: TEAM_POSTS_HERE });
    expect(await failure(postToUpdates(org))).toEqual({
      code: 'BAD_REQUEST',
      message: COMPANY_LINKED,
    });
  });

  it('refuses a team channel that a company linked while Discord answered', async () => {
    const org = await world.connected();

    world.discord.intercept('GET', CHANNEL_LIST, async () => {
      await linkUpdates(org);

      return undefined;
    });

    expect(await failure(postToUpdates(org))).toEqual({
      code: 'BAD_REQUEST',
      message: COMPANY_LINKED,
    });
    expect(
      (await call(router.discord.teamChannels, { teamId: org.team.id }, as(org.admin))).map(
        (channel) => channel.channelId,
      ),
    ).toEqual([GENERAL]);
  });

  it('refuses a customer channel that a team took while Discord answered', async () => {
    const org = await world.connected();

    world.discord.intercept('GET', CHANNEL_LIST, async () => {
      await postToUpdates(org);

      return undefined;
    });

    expect(await failure(linkUpdates(org))).toEqual({
      code: 'BAD_REQUEST',
      message: TEAM_POSTS_HERE,
    });
    expect(await call(router.discord.customerChannels, {}, as(org.admin))).toEqual([]);
  });
});
