import {
  boolean,
  foreignKey,
  index,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { date, id, timestamps } from './columns.ts';
import { teams } from './schema.ts';
import { table } from './table.ts';

// Discord. Each organisation brings its own bot: a member pastes its token, picks a server the bot
// is in, and teams post their triage and task updates to that server's channels as cards.

/** The events that post a record's card, or edit it and reply. */
export const DISCORD_CARD_EVENTS = [
  'triageCreated',
  'triageAccepted',
  'triageDeclined',
  'taskAssigned',
  'taskCompleted',
  'taskMoved',
  'taskReopened',
  'taskCancelled',
] as const;

/** What a team's channel can post: the card events, and a merged pull request's one-off message. */
export const DISCORD_EVENTS = [...DISCORD_CARD_EVENTS, 'pullRequestMerged'] as const;

/** Who a channel's new message for one of its `mentionEvents` pings besides its usual readers. */
export const DISCORD_MENTIONS = ['none', 'here', 'everyone'] as const;

/** `broken` once Discord refused the bot token: nothing posts until a member updates it. */
export const DISCORD_STATUSES = ['active', 'broken'] as const;

/** A Discord server the organisation's bot posts to; its token is in core's vault. */
export const discordConnections = table(
  'discord_connections',
  {
    id: id(),
    orgId: text().notNull(),
    guildId: text().notNull(),
    guildName: text().notNull(),
    guildIconUrl: text(),
    applicationId: text().notNull(),
    /** The application's Ed25519 key, for checking the interactions Discord sends. */
    publicKey: text().notNull(),
    botUserId: text().notNull(),
    botUsername: text().notNull(),
    /** The bot token's id in core's vault (`secrets.read`); the token itself is never stored here. */
    botTokenSecretId: text().notNull(),
    /**
     * The application's OAuth client secret's id in core's vault: with it members link their
     * Discord accounts. Null until an admin saves one.
     */
    clientSecretSecretId: text(),
    /** An admin paused member linking and kept the secret. */
    memberLinkingPaused: boolean().notNull().default(false),
    /** Where the organisation opens erxes: cards link there. */
    webOrigin: text().notNull(),
    status: text({ enum: DISCORD_STATUSES }).notNull().default('active'),
    /** Why the connection is broken, as Discord put it. */
    statusReason: text(),
    /** When `/triage` and `/tasks` were registered in the server; null while slash commands are off. */
    commandsRegisteredAt: date(),
    /** SHA-256 of the command definitions registered: a different one re-registers them. */
    commandsVersion: text(),
    /** Why the last turn-on failed, cleared by the next one that works or by turning them off. */
    commandsError: text(),
    createdBy: text(),
    ...timestamps,
  },
  (t) => [
    unique('operation_discord_connections_org_id_key').on(t.orgId, t.id),
    uniqueIndex('operation_discord_connections_guild_key').on(t.orgId, t.guildId),
    index('operation_discord_connections_application_idx').on(t.orgId, t.applicationId),
  ],
);

/** A channel a team posts to, and which of its events it posts. */
export const discordChannels = table(
  'discord_channels',
  {
    id: id(),
    orgId: text().notNull(),
    teamId: text().notNull(),
    connectionId: text().notNull(),
    channelId: text().notNull(),
    channelName: text().notNull(),
    events: text({ enum: DISCORD_EVENTS }).array().notNull(),
    /** `@here` or `@everyone` on the new message for each of `mentionEvents`. */
    mention: text({ enum: DISCORD_MENTIONS }).notNull().default('none'),
    /** The events that mention: only ones in `events`. */
    mentionEvents: text({ enum: DISCORD_EVENTS }).array().notNull().default([]),
    isActive: boolean().notNull().default(true),
    /** Why the last post failed, cleared by the next one that works. */
    lastError: text(),
    lastSentAt: date(),
    ...timestamps,
  },
  (t) => [
    unique('operation_discord_channels_org_id_key').on(t.orgId, t.id),
    uniqueIndex('operation_discord_channels_team_channel_key').on(t.orgId, t.teamId, t.channelId),
    index('operation_discord_channels_connection_idx').on(t.orgId, t.connectionId),
    foreignKey({
      name: 'operation_discord_channels_team_fkey',
      columns: [t.orgId, t.teamId],
      foreignColumns: [teams.orgId, teams.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'operation_discord_channels_connection_fkey',
      columns: [t.orgId, t.connectionId],
      foreignColumns: [discordConnections.orgId, discordConnections.id],
    }).onDelete('cascade'),
  ],
);

/**
 * What a message is: a record's card in a team's channel, or a merged pull request's one-off
 * message (`recordId` is `pull:<repoId>#<number>`), which nothing edits.
 */
export const DISCORD_AUDIENCES = ['team', 'pull'] as const;

/**
 * A record's card in a channel: later events edit it and reply to it. A job claims the row before
 * it posts (`messageId` null, `claimedAt` set), so two jobs never post the same message twice.
 */
export const discordMessages = table(
  'discord_messages',
  {
    id: id(),
    orgId: text().notNull(),
    /** A task or triage request: a request keeps its id as it becomes a task. */
    recordId: text().notNull(),
    channelId: text().notNull(),
    configId: text().notNull(),
    audience: text({ enum: DISCORD_AUDIENCES }).notNull().default('team'),
    messageId: text(),
    claimedAt: timestamp({ withTimezone: true, precision: 3 }),
    /** The last job that applied to the card: a repeat of it changes nothing. */
    lastJobId: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('operation_discord_messages_record_channel_key').on(
      t.orgId,
      t.recordId,
      t.channelId,
    ),
    index('operation_discord_messages_config_idx').on(t.orgId, t.configId),
    foreignKey({
      name: 'operation_discord_messages_config_fkey',
      columns: [t.orgId, t.configId],
      foreignColumns: [discordChannels.orgId, discordChannels.id],
    }).onDelete('cascade'),
  ],
);

/**
 * A member's Discord sign-in under way: `id` is the one-time OAuth state. Discord's callback fills
 * in the Discord account; only the member who started it confirms it, which links the account.
 */
export const discordLinkStarts = table(
  'discord_link_starts',
  {
    id: text().primaryKey(),
    orgId: text().notNull(),
    userId: text().notNull(),
    connectionId: text().notNull(),
    expiresAt: timestamp({ withTimezone: true, precision: 3 }).notNull(),
    discordUserId: text(),
    username: text(),
    displayName: text(),
    avatarUrl: text(),
    /** SHA-256 of the one-time token the callback sends the browser back with, once Discord returned. */
    resultTokenHash: text(),
    createdAt: timestamp({ withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (t) => [
    index('operation_discord_link_starts_expires_idx').on(t.orgId, t.expiresAt),
    uniqueIndex('operation_discord_link_starts_result_token_key').on(t.orgId, t.resultTokenHash),
    foreignKey({
      name: 'operation_discord_link_starts_connection_fkey',
      columns: [t.orgId, t.connectionId],
      foreignColumns: [discordConnections.orgId, discordConnections.id],
    }).onDelete('cascade'),
  ],
);

/** A member's Discord account: one per member, and one member per account, in an organisation. */
export const discordMembers = table(
  'discord_members',
  {
    id: id(),
    orgId: text().notNull(),
    userId: text().notNull(),
    discordUserId: text().notNull(),
    username: text().notNull(),
    /** The name Discord shows (`global_name`), when the account has one. */
    displayName: text(),
    avatarUrl: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('operation_discord_members_user_key').on(t.orgId, t.userId),
    uniqueIndex('operation_discord_members_discord_user_key').on(t.orgId, t.discordUserId),
  ],
);
