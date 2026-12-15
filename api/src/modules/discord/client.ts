import { createHash } from 'node:crypto';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { config } from '#/config.ts';

// Discord's REST API as the organisation's own bot. Each call takes the bot's token, read from
// core's vault outside any transaction.

/** Discord gives a request 15 seconds; a slower one fails and the job retries. */
const TIMEOUT_MS = 15_000;

/** A Discord id: a number too big for JavaScript, sent as text. */
export const Snowflake = z.string().regex(/^\d{1,20}$/, 'Not a Discord id');

/** Discord's JSON error codes Operation tells apart. */
const DISCORD_CODES = {
  unknownChannel: 10_003,
  unknownGuild: 10_004,
  unknownMessage: 10_008,
  unknownMember: 10_007,
  unknownUser: 10_013,
  cannotEditOthersMessage: 50_005,
  missingAccess: 50_001,
  missingPermissions: 50_013,
} as const;

const ErrorBody = z.object({
  message: z.string().optional(),
  code: z.number().optional(),
  /** OAuth's endpoints say why in this instead. */
  error_description: z.string().optional(),
});

/** A request Discord refused: its HTTP status, and its JSON error code when it sent one. */
export class DiscordError extends Error {
  readonly status: number;
  readonly code: number | undefined;

  constructor(status: number, message: string, code?: number) {
    super(message);
    this.name = 'DiscordError';
    this.status = status;
    this.code = code;
  }
}

/** Discord did not answer: the network failed, or the request timed out or was aborted. */
class DiscordUnreachable extends Error {
  readonly timedOut: boolean;

  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'DiscordUnreachable';
    this.timedOut =
      cause instanceof Error && (cause.name === 'TimeoutError' || cause.name === 'AbortError');
  }
}

const codeOf = (error: unknown) => (error instanceof DiscordError ? error.code : undefined);

const statusOf = (error: unknown) => (error instanceof DiscordError ? error.status : undefined);

/** Discord refused the bot token: the bot was reset or deleted. */
export const isAuthError = (error: unknown) => statusOf(error) === 401;

/** The bot can't see or post in the channel, or the channel is gone. */
const isChannelError = (error: unknown) => {
  const code = codeOf(error);

  return (
    code === DISCORD_CODES.missingAccess ||
    code === DISCORD_CODES.missingPermissions ||
    code === DISCORD_CODES.unknownChannel
  );
};

/** Discord's answer when the bot may have left the server: `botLeft` tells. */
export const mayMeanBotLeft = (error: unknown) => {
  const code = codeOf(error);

  return (
    code === DISCORD_CODES.missingAccess ||
    code === DISCORD_CODES.unknownGuild ||
    code === DISCORD_CODES.unknownChannel
  );
};

/** The card was deleted in Discord, or another bot posted it: post a new one. */
export const isMissingMessage = (error: unknown) => {
  const code = codeOf(error);

  return code === DISCORD_CODES.unknownMessage || code === DISCORD_CODES.cannotEditOthersMessage;
};

/**
 * Worth another try: a rate limit (429), Discord's own trouble (5xx), or no answer. An answer
 * the client can't read, or a bug, fails the same way again.
 */
export const isRetryable = (error: unknown) => {
  if (error instanceof DiscordUnreachable) return true;

  const status = statusOf(error);

  return status !== undefined && (status === 429 || status >= 500);
};

/** The failure in words a member can act on, kept as a channel's or connection's last error. */
export const describe = (error: unknown) => {
  if (isAuthError(error)) return 'Discord refused the bot token. Update the token.';

  if (statusOf(error) === 429) return 'Discord asks to wait. Try again in a few seconds.';

  if (codeOf(error) === DISCORD_CODES.unknownChannel)
    return 'The Discord channel no longer exists.';

  if (isChannelError(error)) {
    return "The bot can't post in this channel. Check its permissions in Discord.";
  }

  if (error instanceof DiscordUnreachable && error.timedOut) {
    return 'Discord did not answer in time.';
  }

  return error instanceof Error ? error.message : String(error);
};

/** A failed call, as a member's procedure answers it. */
export const asMemberError = (error: unknown) => {
  if (isAuthError(error)) return new ORPCError('BAD_REQUEST', { message: describe(error) });

  if (statusOf(error) === 429) {
    return new ORPCError('TOO_MANY_REQUESTS', { message: describe(error) });
  }

  if (isChannelError(error) || codeOf(error) === DISCORD_CODES.unknownGuild) {
    return new ORPCError('BAD_REQUEST', { message: describe(error) });
  }

  return error;
};

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

/** An answer's JSON; a proxy's HTML error page becomes its text as the message. */
const jsonOf = (text: string): unknown => {
  if (!text) return {};

  try {
    return JSON.parse(text);
  } catch {
    return { message: text.slice(0, 200) };
  }
};

const unreachable = (error: unknown) => {
  throw new DiscordUnreachable(error);
};

/** One call as the bot; the answer is parsed with `schema`. */
/** A JSON body, or a form (OAuth's token endpoints take forms). */
type Body = URLSearchParams | Record<string, unknown>;

const encoded = (
  body: Body | undefined,
): { headers: Record<string, string>; body: string | undefined } => {
  if (body === undefined) return { headers: {}, body: undefined };

  if (body instanceof URLSearchParams) {
    return {
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    };
  }

  return { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
};

/**
 * One call to Discord's API with `authorization` (`Bot …`, `Bearer …` or `Basic …`); the answer is
 * parsed with `schema`.
 */
export const discordRequest = async <T>(
  authorization: string,
  method: Method,
  path: string,
  schema: z.ZodType<T>,
  body?: Body,
): Promise<T> => {
  const sent = encoded(body);

  const response = await fetch(`${config.discordApiUrl}${path}`, {
    method,
    headers: {
      authorization,
      'user-agent': 'DiscordBot (https://erxes.io, 1) erxes-operation',
      ...sent.headers,
    },
    body: sent.body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(unreachable);

  const data = jsonOf(await response.text().catch(unreachable));

  if (!response.ok) {
    const error = ErrorBody.safeParse(data).data;
    const reason = error?.message ?? error?.error_description ?? response.statusText;

    throw new DiscordError(
      response.status,
      `Discord answered ${response.status}: ${reason}`,
      error?.code,
    );
  }

  return schema.parse(data);
};

/** One call as the bot. */
const request = <T>(
  token: string,
  method: Method,
  path: string,
  schema: z.ZodType<T>,
  body?: Body,
) => discordRequest(`Bot ${token}`, method, path, schema, body);

const segment = (id: string) => encodeURIComponent(id);

/** A token as Discord's portal copies it, without the spaces a paste can add. */
export const cleanToken = (token: string) => token.replaceAll(/\s/g, '');

const User = z.object({ id: z.string(), username: z.string() });

const Application = z.object({ id: z.string(), name: z.string(), verify_key: z.string() });

const Guild = z.object({ id: z.string(), name: z.string(), icon: z.string().nullish() });

const Channel = z.object({
  id: z.string(),
  name: z.string(),
  type: z.number(),
  position: z.number().optional(),
});

const Message = z.object({ id: z.string() });

/** Text and announcement channels: the ones a bot posts to. */
const MESSAGE_CHANNELS = new Set([0, 5]);

/** Discord pages the bot's servers 200 at a time. */
export const GUILD_PAGE = 200;

export const botUser = (token: string) => request(token, 'GET', '/users/@me', User);

export const application = (token: string) =>
  request(token, 'GET', '/applications/@me', Application);

/** A page of the servers the bot is in, after the server `after`. */
export const botGuilds = (token: string, after?: string) =>
  request(
    token,
    'GET',
    `/users/@me/guilds?limit=${GUILD_PAGE}${after ? `&after=${segment(after)}` : ''}`,
    z.array(Guild),
  );

/** The server, when the bot is in it. */
export const guild = (token: string, guildId: string) =>
  request(token, 'GET', `/guilds/${segment(guildId)}`, Guild);

/** Whether the bot is out of the server: Discord won't show it the server any more. */
export const botLeft = (token: string, guildId: string) =>
  guild(token, guildId).then(
    () => false,
    (error: unknown) => {
      const code = codeOf(error);

      if (code === DISCORD_CODES.unknownGuild || code === DISCORD_CODES.missingAccess) return true;

      throw error;
    },
  );

export const iconUrl = (server: z.infer<typeof Guild>) =>
  server.icon ? `https://cdn.discordapp.com/icons/${server.id}/${server.icon}.png` : null;

/** The server's text and announcement channels, in Discord's order. */
export const guildChannels = async (token: string, guildId: string) =>
  (await request(token, 'GET', `/guilds/${segment(guildId)}/channels`, z.array(Channel)))
    .filter((channel) => MESSAGE_CHANNELS.has(channel.type))
    .toSorted((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map(({ id, name }) => ({ id, name }));

export type MessagePayload = Record<string, unknown>;

/** Discord's nonce is 25 characters at most. */
const nonceOf = (key: string) => createHash('sha256').update(key).digest('hex').slice(0, 25);

/**
 * Posts a message. Discord keeps the first message for a nonce for a few minutes, so a retried
 * job that posts with the same `key` gets that message back instead of a second one. Nobody is
 * pinged unless the payload says so.
 */
export const createMessage = (
  token: string,
  channelId: string,
  payload: MessagePayload,
  key: string,
) =>
  request(token, 'POST', `/channels/${segment(channelId)}/messages`, Message, {
    allowed_mentions: { parse: [] },
    ...payload,
    nonce: nonceOf(key),
    enforce_nonce: true,
  });

export const editMessage = (
  token: string,
  channelId: string,
  messageId: string,
  payload: MessagePayload,
) =>
  request(
    token,
    'PATCH',
    `/channels/${segment(channelId)}/messages/${segment(messageId)}`,
    Message,
    { allowed_mentions: { parse: [] }, ...payload },
  );

/** Deletes a message; one already gone counts as deleted. */
export const deleteMessage = (token: string, channelId: string, messageId: string) =>
  request(
    token,
    'DELETE',
    `/channels/${segment(channelId)}/messages/${segment(messageId)}`,
    z.unknown(),
  ).catch((error: unknown) => {
    const code = codeOf(error);

    if (code !== DISCORD_CODES.unknownMessage && code !== DISCORD_CODES.unknownChannel) throw error;
  });

/** A Discord account as `/users/@me` and a server's member list name it. */
export const DiscordUser = z.object({
  id: z.string(),
  username: z.string(),
  global_name: z.string().nullish(),
  avatar: z.string().nullish(),
});

export type DiscordUser = z.infer<typeof DiscordUser>;

export const avatarUrl = (user: DiscordUser) =>
  user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png` : null;

/**
 * The account as a member of the server, or null when it is not in it. One call per account:
 * reading the whole member list needs a privileged intent.
 */
export const guildMember = (token: string, guildId: string, userId: string) =>
  request(
    token,
    'GET',
    `/guilds/${segment(guildId)}/members/${segment(userId)}`,
    z.object({ user: DiscordUser }),
  ).catch((error: unknown) => {
    const code = codeOf(error);

    if (code === DISCORD_CODES.unknownMember || code === DISCORD_CODES.unknownUser) return null;

    throw error;
  });
