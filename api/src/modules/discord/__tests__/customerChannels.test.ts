import { call, ORPCError } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { DISCORD_EVENTS } from '#/db/discord.ts';
import { router } from '#/router.ts';
import { people } from '#/test/core.ts';
import { COMPANY, type DiscordWorld, discordWorld, GENERAL } from '#/test/discordFlow.ts';
import { UPDATES } from '#/test/discordInteractions.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

let world: DiscordWorld;

beforeAll(async () => {
  world = await discordWorld();
  people.companies.set('company-initech', 'Initech');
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

describe('linking customer channels', () => {
  it('links a channel to a company and its team, named as Discord names it', async () => {
    const { admin, connection, team, customerChannel } = await world.withCustomers();

    expect(customerChannel).toMatchObject({
      connectionId: connection.id,
      channelId: UPDATES,
      channelName: 'updates',
      companyId: COMPANY.id,
      teamId: team.id,
      lastError: null,
    });
    expect(await call(router.discord.customerChannels, {}, as(admin))).toEqual([customerChannel]);
    expect(
      await call(router.discord.customerChannels, { connectionId: connection.id }, as(admin)),
    ).toEqual([customerChannel]);
  });

  it('links all the channels or none', async () => {
    const { admin, connection, team } = await world.connected();

    await call(
      router.discord.removeTeamChannel,
      {
        id: (await call(router.discord.teamChannels, { teamId: team.id }, as(admin)))[0]?.id ?? '',
      },
      as(admin),
    );

    expect(
      await failure(
        call(
          router.discord.linkCustomerChannels,
          {
            connectionId: connection.id,
            channelIds: [UPDATES, '999'],
            companyId: COMPANY.id,
            teamId: team.id,
          },
          as(admin),
        ),
      ),
    ).toEqual({ code: 'BAD_REQUEST', message: "The bot can't see one of these Discord channels" });
    expect(await call(router.discord.customerChannels, {}, as(admin))).toEqual([]);

    const linked = await call(
      router.discord.linkCustomerChannels,
      {
        connectionId: connection.id,
        channelIds: [UPDATES, GENERAL],
        companyId: COMPANY.id,
        teamId: team.id,
      },
      as(admin),
    );

    expect(linked.map((channel) => channel.channelName).toSorted()).toEqual(['general', 'updates']);
    expect(
      (
        await failure(
          call(
            router.discord.linkCustomerChannels,
            {
              connectionId: connection.id,
              channelIds: [UPDATES],
              companyId: COMPANY.id,
              teamId: team.id,
            },
            as(admin),
          ),
        )
      ).code,
    ).toBe('CONFLICT');
  });

  it('refuses an unknown company and more than 25 channels', async () => {
    const { admin, connection, team } = await world.connected();
    const input = { connectionId: connection.id, channelIds: [UPDATES], teamId: team.id };

    expect(
      await failure(
        call(router.discord.linkCustomerChannels, { ...input, companyId: 'nope' }, as(admin)),
      ),
    ).toEqual({ code: 'BAD_REQUEST', message: 'No such company' });
    expect(
      (
        await failure(
          call(
            router.discord.linkCustomerChannels,
            {
              ...input,
              companyId: COMPANY.id,
              channelIds: Array.from({ length: 26 }, (_, index) => String(300 + index)),
            },
            as(admin),
          ),
        )
      ).code,
    ).toBe('BAD_REQUEST');
  });

  it("keeps a team's channel and a customer channel apart, both ways", async () => {
    const { admin, connection, team } = await world.withCustomers();

    expect(
      await failure(
        call(
          router.discord.linkCustomerChannels,
          {
            connectionId: connection.id,
            channelIds: [GENERAL],
            companyId: COMPANY.id,
            teamId: team.id,
          },
          as(admin),
        ),
      ),
    ).toEqual({
      code: 'BAD_REQUEST',
      message:
        'A team posts its cards to this channel. Choose another channel, or remove it from the team first.',
    });
    expect(
      await failure(
        call(
          router.discord.saveTeamChannel,
          {
            teamId: team.id,
            connectionId: connection.id,
            channelId: UPDATES,
            events: [...DISCORD_EVENTS],
          },
          as(admin),
        ),
      ),
    ).toEqual({
      code: 'BAD_REQUEST',
      message:
        'This channel is linked to a company: team cards must not reach customers. Choose another channel.',
    });
  });

  it('turns slash commands on when linking while they are off', async () => {
    const { admin, connection, team } = await world.connected();

    await call(router.discord.disableCommands, { connectionId: connection.id }, as(admin));
    await call(
      router.discord.removeTeamChannel,
      {
        id: (await call(router.discord.teamChannels, { teamId: team.id }, as(admin)))[0]?.id ?? '',
      },
      as(admin),
    );
    world.discord.setEndpoint('9001', null);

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

    const [listed] = await call(router.discord.connections, {}, as(admin));

    expect(listed?.commandsRegisteredAt).toBeInstanceOf(Date);
    expect(world.discord.commandsIn('9001')).toEqual(expect.arrayContaining(['triage', 'tasks']));
  });
});

describe('changing and removing a customer channel', () => {
  it('changes its company and team', async () => {
    const { admin, customerChannel } = await world.withCustomers();
    const other = await call(router.teams.create, { name: 'Support' }, as(admin));

    const saved = await call(
      router.discord.saveCustomerChannel,
      { id: customerChannel.id, companyId: 'company-initech', teamId: other.id },
      as(admin),
    );

    expect(saved).toMatchObject({
      id: customerChannel.id,
      companyId: 'company-initech',
      teamId: other.id,
    });
  });

  it('removes it, and a server with customer channels cannot be disconnected until then', async () => {
    const { admin, connection, customerChannel } = await world.withCustomers();

    expect(
      await failure(call(router.discord.disconnect, { id: connection.id }, as(admin))),
    ).toEqual({
      code: 'BAD_REQUEST',
      message: "Unlink this server's customer channels before disconnecting it",
    });

    expect(
      await call(router.discord.removeCustomerChannel, { id: customerChannel.id }, as(admin)),
    ).toEqual({ id: customerChannel.id });
    expect(await call(router.discord.disconnect, { id: connection.id }, as(admin))).toEqual({
      id: connection.id,
    });
  });
});

describe('access', () => {
  it('another organisation sees and changes none of them', async () => {
    const { connection, team, customerChannel } = await world.withCustomers();
    const outsider = memberOf(newOrg(), 'outsider');

    expect(await call(router.discord.customerChannels, {}, as(outsider))).toEqual([]);
    expect(
      (
        await failure(
          call(
            router.discord.linkCustomerChannels,
            {
              connectionId: connection.id,
              channelIds: [UPDATES],
              companyId: COMPANY.id,
              teamId: team.id,
            },
            as(outsider),
          ),
        )
      ).code,
    ).toBe('NOT_FOUND');
    expect(
      (
        await failure(
          call(
            router.discord.saveCustomerChannel,
            { id: customerChannel.id, companyId: COMPANY.id, teamId: team.id },
            as(outsider),
          ),
        )
      ).code,
    ).toBe('NOT_FOUND');
    expect(
      (
        await failure(
          call(router.discord.removeCustomerChannel, { id: customerChannel.id }, as(outsider)),
        )
      ).code,
    ).toBe('NOT_FOUND');
  });

  it('needs discord.manage', async () => {
    const viewer = memberOf(newOrg(), 'viewer', [PERMISSIONS.teamView]);
    const id = 'x';

    const calls = [
      call(router.discord.customerChannels, {}, as(viewer)),
      call(
        router.discord.linkCustomerChannels,
        { connectionId: id, channelIds: [UPDATES], companyId: id, teamId: id },
        as(viewer),
      ),
      call(router.discord.saveCustomerChannel, { id, companyId: id, teamId: id }, as(viewer)),
      call(router.discord.removeCustomerChannel, { id }, as(viewer)),
    ];

    for (const attempt of calls) {
      expect((await failure(attempt)).code).toBe('FORBIDDEN');
    }
  });
});
