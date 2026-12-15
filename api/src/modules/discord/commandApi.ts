import { createHash } from 'node:crypto';
import { z } from 'zod';
import { PLUGIN } from '#/config.ts';
import { inOrder } from '#/lib/sequence.ts';
import { discordRequest } from './client.ts';

// The slash commands Operation registers in a connected server, and the calls to Discord that turn
// them on and off. Each call goes as the bot; a server keeps any other command the bot has.

/** `/triage new` reports to the channel's team; `/tasks` lists the channel's company's records. */
const COMMANDS = [
  {
    name: 'triage',
    description: 'Report an issue to the team',
    type: 1,
    options: [{ type: 1, name: 'new', description: 'Report a new issue to the team' }],
  },
  { name: 'tasks', description: "List this company's tasks", type: 1 },
] as const;

const NAMES = new Set<string>(COMMANDS.map((command) => command.name));

/** Which definitions a server has: a connection with another version registers them again. */
export const COMMANDS_VERSION = createHash('sha256').update(JSON.stringify(COMMANDS)).digest('hex');

/** Where Discord sends the organisation's interactions: core's public route at its address. */
export const interactionsUrl = (webOrigin: string, orgId: string) =>
  `${webOrigin}/core/v1/plugins/${PLUGIN}/public/${orgId}/discord/interactions`;

/** Discord sends interactions only to a public https address. */
export const isPublicHttps = (webOrigin: string) => {
  const { protocol, hostname } = new URL(webOrigin);

  return (
    protocol === 'https:' &&
    hostname !== 'localhost' &&
    hostname !== '127.0.0.1' &&
    hostname !== '[::1]' &&
    !hostname.endsWith('.localhost')
  );
};

const bot = (token: string) => `Bot ${token}`;

const segment = (id: string) => encodeURIComponent(id);

const Application = z.object({
  id: z.string(),
  verify_key: z.string(),
  interactions_endpoint_url: z.string().nullish(),
});

const Command = z.object({ id: z.string(), name: z.string() });

export const applicationOf = (token: string) =>
  discordRequest(bot(token), 'GET', '/applications/@me', Application);

/** Points the application's interactions at `url`, or back to the Gateway with null. */
export const setInteractionsUrl = (token: string, url: string | null) =>
  discordRequest(bot(token), 'PATCH', '/applications/@me', Application, {
    interactions_endpoint_url: url,
  });

type Guild = { applicationId: string; guildId: string };

const commandsPath = ({ applicationId, guildId }: Guild) =>
  `/applications/${segment(applicationId)}/guilds/${segment(guildId)}/commands`;

/**
 * The bot's own slash commands, global and in the server: any but Operation's two. A bot with
 * some gets them through the Gateway, which an Interactions Endpoint URL turns off.
 */
export const ownCommands = async (token: string, guild: Guild) => {
  const lists = await Promise.all([
    discordRequest(
      bot(token),
      'GET',
      `/applications/${segment(guild.applicationId)}/commands`,
      z.array(Command),
    ),
    discordRequest(bot(token), 'GET', commandsPath(guild), z.array(Command)),
  ]);

  return [
    ...new Set(
      lists
        .flat()
        .map((command) => command.name)
        .filter((name) => !NAMES.has(name)),
    ),
  ];
};

/**
 * Registers each command in the server, one at a time: Discord replaces a command of the same
 * name and leaves the bot's others alone, which a bulk overwrite would delete.
 */
export const registerCommands = (token: string, guild: Guild) =>
  inOrder(COMMANDS, (command) =>
    discordRequest(bot(token), 'POST', commandsPath(guild), Command, { ...command }),
  );

/** Deletes Operation's two commands from the server, and none of the bot's others. */
export const unregisterCommands = async (token: string, guild: Guild) => {
  const commands = await discordRequest(bot(token), 'GET', commandsPath(guild), z.array(Command));

  await inOrder(
    commands.filter((each) => NAMES.has(each.name)),
    (command) =>
      discordRequest(
        bot(token),
        'DELETE',
        `${commandsPath(guild)}/${segment(command.id)}`,
        z.unknown(),
      ),
  );
};

/** The message an interaction's answer posted, which Discord creates once the answer arrives. */
export const originalMessage = (
  token: string,
  interaction: { applicationId: string; token: string },
) =>
  discordRequest(
    bot(token),
    'GET',
    `/webhooks/${segment(interaction.applicationId)}/${segment(interaction.token)}/messages/@original`,
    z.object({ id: z.string() }),
  );
