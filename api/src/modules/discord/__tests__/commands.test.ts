import { call, ORPCError } from '@orpc/server';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { withOrg } from '#/db/client.ts';
import { discordConnections } from '#/db/discord.ts';
import { JOBS } from '#/jobNames.ts';
import { router } from '#/router.ts';
import { BOT_TOKEN, GUILD, OTHER_BOT_TOKEN } from '#/test/discord.ts';
import { type DiscordWorld, discordWorld, WEB_ORIGIN } from '#/test/discordFlow.ts';
import { slash, UPDATES } from '#/test/discordInteractions.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

let world: DiscordWorld;

beforeAll(async () => {
  world = await discordWorld();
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

/** The application's commands in the fake server. */
const SERVER_COMMANDS = /^\/applications\/9001\/guilds\/111\/commands$/;

describe('turning slash commands on', () => {
  it('turns them on when a server connects: the endpoint points at erxes and both commands are registered', async () => {
    world.discord.setEndpoint('9001', null);

    const { orgId, connection, admin } = await world.connected();

    expect(world.discord.endpointOf('9001')).toBe(urlOf(orgId));
    expect(world.discord.commandsIn('9001')).toEqual(expect.arrayContaining(['triage', 'tasks']));

    const [listed] = await call(router.discord.connections, {}, as(admin));

    expect(listed).toMatchObject({ id: connection.id, commandsError: null });
    expect(listed?.commandsRegisteredAt).toBeInstanceOf(Date);
    expect(listed?.commandsVersion).toMatch(/^[\da-f]{64}$/);
  });

  it('turns them on again where the endpoint is erxes already', async () => {
    const { orgId, admin, connection } = await world.connected();

    await call(router.discord.disableCommands, { connectionId: connection.id }, as(admin));
    world.discord.setEndpoint('9001', urlOf(orgId));

    const on = await call(
      router.discord.enableCommands,
      { connectionId: connection.id },
      as(admin),
    );

    expect(on).toMatchObject({ commandsError: null });
    expect(on.commandsRegisteredAt).toBeInstanceOf(Date);
  });

  it('a connect that fails to turn them on keeps the connection, with the reason', async () => {
    world.discord.setEndpoint('9001', ELSEWHERE);

    const { admin } = await world.connected();
    const [listed] = await call(router.discord.connections, {}, as(admin));

    expect(listed).toMatchObject({ status: 'active', commandsRegisteredAt: null });
    expect(listed?.commandsError).toContain(ELSEWHERE);

    world.discord.setEndpoint('9001', null);
  });

  it('refuses an address Discord cannot reach', async () => {
    const orgId = newOrg();
    const admin = memberOf(orgId, 'admin');

    await call(
      router.discord.connect,
      { token: BOT_TOKEN, guildId: GUILD.id, webOrigin: 'http://localhost:3000' },
      as(admin),
    );

    const [listed] = await call(router.discord.connections, {}, as(admin));

    expect(listed?.commandsError).toMatch(/public https address/);
    expect(
      (
        await failure(
          call(router.discord.enableCommands, { connectionId: listed?.id ?? '' }, as(admin)),
        )
      ).code,
    ).toBe('BAD_REQUEST');
  });
});

describe('turning slash commands off', () => {
  it("deletes Operation's two commands and none of the bot's own", async () => {
    world.discord.setEndpoint('9001', null);

    const { admin, connection } = await world.connected();

    world.discord.addCommand('9001', 'weather');

    const off = await call(
      router.discord.disableCommands,
      { connectionId: connection.id },
      as(admin),
    );

    expect(off).toMatchObject({
      commandsRegisteredAt: null,
      commandsVersion: null,
      commandsError: null,
    });
    expect(world.discord.commandsIn('9001')).toEqual(['weather']);

    world.discord.clearCommands('9001');
  });

  it('turns them off once the bot lost the commands scope, and stays on when Discord fails', async () => {
    world.discord.setEndpoint('9001', null);

    const { admin, connection } = await world.connected();

    const turnOff = () =>
      failure(call(router.discord.disableCommands, { connectionId: connection.id }, as(admin)));

    const registeredAt = async () =>
      (await call(router.discord.connections, {}, as(admin)))[0]?.commandsRegisteredAt;

    world.discord.fail('GET', SERVER_COMMANDS, 500);

    // Discord's own failure reaches the member unchanged, as a server error.
    const outage = await turnOff();

    expect(outage.code).toBe('thrown');
    expect(outage.message).toContain('Discord answered 500: Refused');
    expect(await registeredAt()).toBeInstanceOf(Date);

    world.discord.fail('GET', SERVER_COMMANDS, 403, 50_001);

    expect((await turnOff()).code).toBe('ok');
    expect(await registeredAt()).toBeNull();

    world.discord.clearCommands('9001');
  });
});

describe('a failed turn-on', () => {
  it('says why: an address Discord could not reach, or a bot without the commands scope', async () => {
    world.discord.setEndpoint('9001', null);

    const { orgId, admin, connection } = await world.connected();

    await call(router.discord.disableCommands, { connectionId: connection.id }, as(admin));
    world.discord.setEndpoint('9001', null);

    const turnOn = () =>
      failure(call(router.discord.enableCommands, { connectionId: connection.id }, as(admin)));

    world.discord.fail('PATCH', /^\/applications\/@me$/, 400);

    expect(await turnOn()).toEqual({
      code: 'BAD_REQUEST',
      message: `Discord could not reach erxes at ${urlOf(orgId)}. Make sure the address is public and try again.`,
    });

    const scope =
      'The bot may not add slash commands to this server. Add it again with the applications.commands scope.';

    world.discord.fail('POST', SERVER_COMMANDS, 403, 50_001);

    expect(await turnOn()).toEqual({ code: 'BAD_REQUEST', message: scope });
    expect(await call(router.discord.connections, {}, as(admin))).toMatchObject([
      { commandsRegisteredAt: null, commandsError: scope },
    ]);

    world.discord.clearCommands('9001');
  });
});

describe('releasing a bot', () => {
  it('disconnecting deletes the commands and clears the endpoint that is erxes', async () => {
    world.discord.setEndpoint('9001', null);

    const { orgId, admin, connection } = await world.connected();

    expect(world.discord.endpointOf('9001')).toBe(urlOf(orgId));

    await call(router.discord.disconnect, { id: connection.id }, as(admin));

    expect(world.discord.commandsIn('9001')).not.toContain('triage');
    expect(world.discord.endpointOf('9001')).toBeNull();
  });

  it('switching to another bot releases the old one and turns the new one on', async () => {
    world.discord.setEndpoint('9001', null);
    world.discord.setEndpoint('9002', null);

    const { orgId, admin } = await world.connected();

    const switched = await call(
      router.discord.connect,
      { token: OTHER_BOT_TOKEN, guildId: GUILD.id, webOrigin: WEB_ORIGIN },
      as(admin),
    );

    expect(switched).toMatchObject({ applicationId: '9002', commandsError: null });
    expect(world.discord.endpointOf('9001')).toBeNull();
    expect(world.discord.commandsIn('9001')).not.toContain('tasks');
    expect(world.discord.endpointOf('9002')).toBe(urlOf(orgId));
    expect(world.discord.commandsIn('9002')).toEqual(expect.arrayContaining(['triage', 'tasks']));

    await call(router.discord.disconnect, { id: switched.id }, as(admin));
  });
});

describe('older command definitions', () => {
  it('an interaction re-registers them in the background, once a minute', async () => {
    world.discord.setEndpoint('9001', null);

    const { orgId, connection } = await world.withCustomers();

    // A server registered before the definitions changed.
    await withOrg(orgId, (tx) =>
      tx
        .update(discordConnections)
        .set({ commandsVersion: 'old' })
        .where(eq(discordConnections.id, connection.id)),
    );
    await world.takeJobs(orgId);

    await world.interact(orgId, slash(UPDATES, 'tasks'));
    await world.interact(orgId, slash(UPDATES, 'tasks'));

    const jobs = (await world.takeJobs(orgId)).filter((job) => job.name === JOBS.discordCommands);

    expect(jobs).toHaveLength(1);

    await Promise.all(jobs.map((job) => world.runJob(orgId, job)));

    const [listed] = await call(router.discord.connections, {}, as(memberOf(orgId, 'admin')));

    expect(listed?.commandsVersion).toMatch(/^[\da-f]{64}$/);
  });

  it('a re-registration retries Discord trouble, keeps a refusal, and does nothing once they are off', async () => {
    world.discord.setEndpoint('9001', null);

    const { orgId, admin, connection } = await world.withCustomers();

    await withOrg(orgId, (tx) =>
      tx
        .update(discordConnections)
        .set({ commandsVersion: 'old' })
        .where(eq(discordConnections.id, connection.id)),
    );
    await world.takeJobs(orgId);
    await world.interact(orgId, slash(UPDATES, 'tasks'));

    const [job] = (await world.takeJobs(orgId)).filter(
      (each) => each.name === JOBS.discordCommands,
    );

    if (!job) throw new Error('No commands job queued');

    world.discord.fail('POST', SERVER_COMMANDS, 500);

    expect((await world.attemptJob(orgId, job)).status).toBe(500);

    world.discord.fail('POST', SERVER_COMMANDS, 400);

    expect((await world.attemptJob(orgId, job)).status).toBe(204);
    expect(await call(router.discord.connections, {}, as(admin))).toMatchObject([
      { commandsVersion: 'old', commandsError: 'Discord answered 400: Refused' },
    ]);

    await call(router.discord.disableCommands, { connectionId: connection.id }, as(admin));
    await world.runJob(orgId, job);

    expect(world.discord.commandsIn('9001')).toEqual([]);
  });
});

describe('access', () => {
  it('needs discord.manage, and another organisation sees no such connection', async () => {
    const { connection } = await world.connected();
    const outsider = memberOf(newOrg(), 'outsider');
    const viewer = memberOf(newOrg(), 'viewer', [PERMISSIONS.teamView]);

    for (const procedure of [router.discord.enableCommands, router.discord.disableCommands]) {
      expect(
        (await failure(call(procedure, { connectionId: connection.id }, as(outsider)))).code,
      ).toBe('NOT_FOUND');
      expect(
        (await failure(call(procedure, { connectionId: connection.id }, as(viewer)))).code,
      ).toBe('FORBIDDEN');
    }
  });
});
