import type { DISCORD_EVENTS, discordChannels } from '#/db/discord.ts';

// A team channel's own mention: `@here` or `@everyone` on the new message for the events it picked.

export type ChannelMention = 'here' | 'everyone';

type DiscordEvent = (typeof DISCORD_EVENTS)[number];

/** Who the channel's new message for `event` pings, or null for nobody. */
export const channelMentionOf = (
  channel: Pick<typeof discordChannels.$inferSelect, 'mention' | 'mentionEvents'>,
  event: DiscordEvent,
): ChannelMention | null =>
  channel.mention !== 'none' && channel.mentionEvents.includes(event) ? channel.mention : null;

/** What a message with `channel` may ping: everyone in the channel, and `users`. */
export const allowedMentions = (channel: ChannelMention | null, users: string[] = []) => ({
  parse: channel ? ['everyone'] : [],
  ...(users.length > 0 ? { users } : {}),
});
