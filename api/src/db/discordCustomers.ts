import { foreignKey, index, text, unique, uniqueIndex } from 'drizzle-orm/pg-core';
import { id, timestamps } from './columns.ts';
import { discordConnections } from './discord.ts';
import { teams } from './schema.ts';
import { table } from './table.ts';

// Discord's customer side: a company's channels, where its people report with `/triage new` and
// read their records with `/tasks`, and the thread each report keeps there.

/**
 * A company's Discord channel and the team that receives its reports. A channel is a customer
 * channel or a team's channel, never both, so team cards never reach a customer.
 */
export const discordCustomerChannels = table(
  'discord_customer_channels',
  {
    id: id(),
    orgId: text().notNull(),
    connectionId: text().notNull(),
    channelId: text().notNull(),
    channelName: text().notNull(),
    companyId: text().notNull(),
    teamId: text().notNull(),
    /** Why the last customer update failed, cleared by the next one that works. */
    lastError: text(),
    ...timestamps,
  },
  (t) => [
    unique('operation_discord_customer_channels_org_id_key').on(t.orgId, t.id),
    uniqueIndex('operation_discord_customer_channels_channel_key').on(t.orgId, t.channelId),
    index('operation_discord_customer_channels_connection_idx').on(t.orgId, t.connectionId),
    index('operation_discord_customer_channels_company_idx').on(t.orgId, t.companyId),
    foreignKey({
      name: 'operation_discord_customer_channels_team_fkey',
      columns: [t.orgId, t.teamId],
      foreignColumns: [teams.orgId, teams.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'operation_discord_customer_channels_connection_fkey',
      columns: [t.orgId, t.connectionId],
      foreignColumns: [discordConnections.orgId, discordConnections.id],
    }).onDelete('cascade'),
  ],
);

/**
 * Who reported a task or triage request with `/triage new`, and where. A request keeps its id as
 * it becomes a task, so the row follows it; it stays when the channel or server goes.
 */
export const discordReports = table(
  'discord_reports',
  {
    id: id(),
    orgId: text().notNull(),
    recordId: text().notNull(),
    connectionId: text().notNull(),
    guildId: text().notNull(),
    channelId: text().notNull(),
    discordUserId: text().notNull(),
    username: text().notNull(),
    displayName: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('operation_discord_reports_record_key').on(t.orgId, t.recordId),
    // How many reports a Discord account sent lately, for the hourly limit.
    index('operation_discord_reports_user_created_idx').on(t.orgId, t.discordUserId, t.createdAt),
  ],
);

/**
 * A report's thread in its customer channel: the confirmation message updates reply to.
 * `messageId` is null until a job reads it from Discord, or for a report from before the thread.
 */
export const discordCustomerThreads = table(
  'discord_customer_threads',
  {
    id: id(),
    orgId: text().notNull(),
    recordId: text().notNull(),
    customerChannelId: text().notNull(),
    channelId: text().notNull(),
    /** The reporter's Discord user id: each update mentions them. */
    reporterId: text().notNull(),
    messageId: text(),
    /** The last job that replied: a repeat of it posts nothing. */
    lastJobId: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('operation_discord_customer_threads_record_key').on(t.orgId, t.recordId),
    index('operation_discord_customer_threads_channel_idx').on(t.orgId, t.customerChannelId),
    foreignKey({
      name: 'operation_discord_customer_threads_channel_fkey',
      columns: [t.orgId, t.customerChannelId],
      foreignColumns: [discordCustomerChannels.orgId, discordCustomerChannels.id],
    }).onDelete('cascade'),
  ],
);
