import { z } from 'zod';
import type { Api } from './api.ts';
import { GUILD } from './discord.ts';
import { signInteraction } from './discordApps.ts';
import { DISCORD_USERS, type FakeDiscordUser } from './discordOAuth.ts';

// Interactions as Discord sends them from the fake server: a slash command, a modal's submit or a
// button click, signed with the application's key and forwarded by core.

/** `#updates` in the fake server: the customer channel the tests link. */
export const UPDATES = '202';

let next = 0;

type Data = Record<string, unknown>;

/** An interaction of `type` in `channelId`, by `user`, with a fresh id and token. */
export const interactionOf = (
  type: number,
  channelId: string,
  data: Data | undefined,
  user: FakeDiscordUser = DISCORD_USERS.mallory,
) => {
  next += 1;

  return {
    id: String(900_000 + next),
    application_id: '9001',
    type,
    token: `interaction-token-${next}`,
    guild_id: GUILD.id,
    channel_id: channelId,
    channel: { id: channelId },
    member: { user: { id: user.id, username: user.username, global_name: user.global_name } },
    ...(data && { data }),
  };
};

/** What sending an interaction needs of it: whose it is, its token and its channel. */
export type FakeInteraction = { application_id: string; token: string; channel_id: string };

export const PING = () => ({ ...interactionOf(1, UPDATES, undefined), guild_id: undefined });

/** `/<name>`, or `/<name> <sub>`. */
export const slash = (channelId: string, name: string, sub?: string, user?: FakeDiscordUser) =>
  interactionOf(
    2,
    channelId,
    { name, type: 1, ...(sub && { options: [{ type: 1, name: sub }] }) },
    user,
  );

/** The `/triage new` modal submitted with `values`. */
export const submitReport = (
  channelId: string,
  values: { title: string; details?: string; priority?: string },
  user?: FakeDiscordUser,
) =>
  interactionOf(
    5,
    channelId,
    {
      custom_id: 'operation:triage-new',
      components: [
        { type: 18, component: { type: 4, custom_id: 'title', value: values.title } },
        { type: 18, component: { type: 4, custom_id: 'details', value: values.details ?? '' } },
        {
          type: 18,
          component: {
            type: 3,
            custom_id: 'priority',
            values: values.priority ? [values.priority] : [],
          },
        },
      ],
    },
    user,
  );

/** A click on the button `customId`. */
export const click = (channelId: string, customId: string) =>
  interactionOf(3, channelId, { custom_id: customId, component_type: 2 });

const Answered = z.object({
  type: z.number(),
  data: z.record(z.string(), z.unknown()).optional(),
});

export type Answered = z.infer<typeof Answered>;

type Signing = { timestamp?: string; signature?: string };

/**
 * Sends `interaction` to the organisation's interactions endpoint as core forwards it. A visible
 * message the answer carries is posted in the fake Discord, as Discord would.
 */
export const interact = async (
  api: Api,
  orgId: string,
  interaction: FakeInteraction,
  signing: Signing & { respond: (token: string, channelId: string, body: Data) => Promise<string> },
) => {
  const body = JSON.stringify(interaction);
  const timestamp = signing.timestamp ?? String(Math.floor(Date.now() / 1000));

  const response = await fetch(`${api.base}/api/public/discord/interactions`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${await api.core.publicCall(orgId, body)}`,
      'content-type': 'application/json',
      'x-signature-ed25519':
        signing.signature ?? signInteraction(interaction.application_id, timestamp, body),
      'x-signature-timestamp': timestamp,
    },
    body,
  });

  if (response.status !== 200) return { status: response.status, answer: null };

  const answer = Answered.parse(await response.json());
  const flags = z.number().optional().parse(answer.data?.flags) ?? 0;

  if (answer.type === 4 && answer.data && (flags & 64) === 0) {
    await signing.respond(interaction.token, interaction.channel_id, answer.data);
  }

  return { status: response.status, answer };
};
