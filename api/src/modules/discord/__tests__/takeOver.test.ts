import { call, ORPCError } from '@orpc/server';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vite-plus/test';
import { router } from '#/router.ts';
import { type DiscordWorld, discordWorld, WEB_ORIGIN } from '#/test/discordFlow.ts';
import { as } from '#/test/helpers.ts';

// A bot something else gets interactions for: its endpoint points elsewhere, or it has slash
// commands of its own that reach it through the Gateway. Only a member's take-over turns it on.

let world: DiscordWorld;

beforeAll(async () => {
  world = await discordWorld();
});

afterEach(() => {
  world.discord.setEndpoint('9001', null);
  world.discord.clearCommands('9001');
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

const urlOf = (orgId: string) =>
  `${WEB_ORIGIN}/core/v1/plugins/operation/public/${orgId}/discord/interactions`;

const ELSEWHERE = 'https://bots.example.com/interactions';

const OWN_COMMANDS = `This bot has slash commands of its own (/weather, /ping, /roll and 1 more). Discord sends them to the bot through the Gateway, and turning slash commands on here sends them to erxes instead, so they stop working. Use a bot made for erxes, or take this one over.`;

describe('a bot with slash commands of its own', () => {
  it('connecting leaves it alone and keeps why, naming its commands', async () => {
    world.discord.addCommand('9001', 'weather', null);
    world.discord.addCommand('9001', 'ping', null);
    world.discord.addCommand('9001', 'roll');
    world.discord.addCommand('9001', 'quote');

    const { admin } = await world.connected();
    const [listed] = await call(router.discord.connections, {}, as(admin));

    expect(listed).toMatchObject({
      status: 'active',
      commandsRegisteredAt: null,
      commandsError: OWN_COMMANDS,
    });
    expect(world.discord.endpointOf('9001')).toBeNull();
    expect(world.discord.commandsIn('9001')).not.toContain('triage');
  });

  it('turning on is refused with a 409 until the member takes it over', async () => {
    world.discord.addCommand('9001', 'weather', null);

    const { orgId, admin, connection } = await world.connected();

    const refused = await failure(
      call(router.discord.enableCommands, { connectionId: connection.id }, as(admin)),
    );

    expect(refused.code).toBe('CONFLICT');
    expect(refused.message).toContain('(/weather)');
    expect(world.discord.endpointOf('9001')).toBeNull();

    const on = await call(
      router.discord.enableCommands,
      { connectionId: connection.id, takeOver: true },
      as(admin),
    );

    expect(on).toMatchObject({ commandsError: null });
    expect(on.commandsRegisteredAt).toBeInstanceOf(Date);
    expect(world.discord.endpointOf('9001')).toBe(urlOf(orgId));
    expect(world.discord.commandsIn('9001')).toEqual(expect.arrayContaining(['triage', 'tasks']));
  });

  it("a bot with only Operation's two commands turns on without asking", async () => {
    world.discord.addCommand('9001', 'triage', null);
    world.discord.addCommand('9001', 'tasks');

    const { orgId, admin } = await world.connected();
    const [listed] = await call(router.discord.connections, {}, as(admin));

    expect(listed).toMatchObject({ commandsError: null });
    expect(listed?.commandsRegisteredAt).toBeInstanceOf(Date);
    expect(world.discord.endpointOf('9001')).toBe(urlOf(orgId));
  });
});

describe('a bot whose endpoint points elsewhere', () => {
  it('connecting leaves the endpoint alone and keeps why', async () => {
    world.discord.setEndpoint('9001', ELSEWHERE);

    const { admin } = await world.connected();
    const [listed] = await call(router.discord.connections, {}, as(admin));

    expect(listed).toMatchObject({ commandsRegisteredAt: null });
    expect(listed?.commandsError).toContain(ELSEWHERE);
    expect(world.discord.endpointOf('9001')).toBe(ELSEWHERE);
  });

  it('turning on is refused with a 409, and a take-over points it at erxes', async () => {
    world.discord.setEndpoint('9001', ELSEWHERE);

    const { orgId, admin, connection } = await world.connected();

    expect(
      await failure(
        call(router.discord.enableCommands, { connectionId: connection.id }, as(admin)),
      ),
    ).toEqual({
      code: 'CONFLICT',
      message: `This bot sends its interactions to ${ELSEWHERE}. Turning slash commands on sends them to erxes instead, so whatever uses that address stops getting them. Use a bot made for erxes, or take this one over.`,
    });
    expect(world.discord.endpointOf('9001')).toBe(ELSEWHERE);

    const on = await call(
      router.discord.enableCommands,
      { connectionId: connection.id, takeOver: true },
      as(admin),
    );

    expect(on).toMatchObject({ commandsError: null });
    expect(world.discord.endpointOf('9001')).toBe(urlOf(orgId));
  });
});
