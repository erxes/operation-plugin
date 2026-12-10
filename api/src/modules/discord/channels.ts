import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { type Tx, uniqueViolation, withOrg } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import {
  DISCORD_EVENTS,
  DISCORD_MENTIONS,
  discordChannels,
  discordMessages,
} from '#/db/discord.ts';
import { discordCustomerChannels } from '#/db/discordCustomers.ts';
import { teams } from '#/db/schema.ts';
import {
  conflict,
  found,
  notFound,
  reads,
  readsOutside,
  refused,
  writes,
  writesThroughCore,
} from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';
import { getTeam } from '#/modules/teams/service.ts';
import { testMessage } from './card.ts';
import { createMessage, guildChannels, Snowflake } from './client.ts';
import {
  asBot,
  channelColumns,
  getChannel,
  getConnection,
  lockConnection,
  recordSent,
  TeamChannel,
} from './store.ts';

// A team's Discord channels (team settings › Discord): where its triage and task cards go.

/** A server's text channels, from Discord, for the channel picker. */
const channels = readsOutside(PERMISSIONS.discordManage)
  .route({ summary: "List a connected Discord server's text channels, fetched from Discord" })
  .input(z.object({ connectionId: Id }))
  .output(z.array(z.object({ id: Snowflake, name: z.string() })))
  .handler(async ({ input, context: { member } }) => {
    const connection = await withOrg(member.orgId, (tx) => getConnection(tx, input.connectionId));

    return asBot(member.orgId, connection, undefined, (token) =>
      guildChannels(token, connection.guildId),
    );
  });

const teamChannels = reads(PERMISSIONS.discordManage)
  .route({
    summary:
      "List a team's Discord channels, or every team's without teamId, and the events each posts, oldest first",
  })
  .input(z.object({ teamId: Id.optional() }))
  .output(z.array(TeamChannel))
  .handler(({ input, context: { tx } }) =>
    tx
      .select(channelColumns)
      .from(discordChannels)
      .where(input.teamId ? eq(discordChannels.teamId, input.teamId) : undefined)
      .orderBy(asc(discordChannels.createdAt), asc(discordChannels.id)),
  );

/** A customer channel can't also be a team channel: team cards must never reach a customer. */
const checkNotCustomerChannel = async (tx: Tx, channelId: string) => {
  const [customer] = await tx
    .select({ id: discordCustomerChannels.id })
    .from(discordCustomerChannels)
    .where(eq(discordCustomerChannels.channelId, channelId));

  if (customer) {
    throw refused(
      'This channel is linked to a company: team cards must not reach customers. Choose another channel.',
    );
  }
};

const Events = z
  .array(z.enum(DISCORD_EVENTS))
  .min(1, 'Choose at least one event to post')
  .transform((events) => [...new Set(events)]);

/**
 * Adds a channel to a team, or changes one (`id`). Discord confirms the bot sees the channel.
 * Moving it to another channel forgets its cards, so the next event posts them there.
 */
const saveTeamChannel = writesThroughCore(PERMISSIONS.discordManage)
  .route({
    summary:
      "Add a Discord channel a team posts to, or change its channel, events or whether it's on",
  })
  .input(
    z.object({
      id: Id.optional(),
      teamId: Id,
      connectionId: Id,
      channelId: Snowflake,
      events: Events,
      isActive: z.boolean().default(true),
      /** Left out: a new channel mentions nobody, a saved one keeps its mention. */
      mention: z.enum(DISCORD_MENTIONS).optional(),
      /** The events that mention; ones the channel doesn't post are dropped. */
      mentionEvents: z.array(z.enum(DISCORD_EVENTS)).optional(),
    }),
  )
  .output(TeamChannel)
  .handler(async ({ input: { id, mention, mentionEvents, ...input }, context: { member } }) => {
    const { connection, previous } = await withOrg(member.orgId, async (tx) => {
      await getTeam(tx, input.teamId);

      const saved = id ? await getChannel(tx, id) : null;

      if (saved && saved.teamId !== input.teamId) throw notFound('Discord channel');

      await checkNotCustomerChannel(tx, input.channelId);

      return { connection: await getConnection(tx, input.connectionId), previous: saved };
    });

    const visible = await asBot(member.orgId, connection, previous?.id, (token) =>
      guildChannels(token, connection.guildId),
    );

    const channel = visible.find((each) => each.id === input.channelId);

    if (!channel) throw refused("The bot can't see this Discord channel");

    const values = {
      ...input,
      channelName: channel.name,
      lastError: null,
      mention: mention ?? previous?.mention ?? 'none',
      mentionEvents: [...new Set(mentionEvents ?? previous?.mentionEvents ?? [])].filter((event) =>
        input.events.includes(event),
      ),
    };

    return withOrg(member.orgId, async (tx) => {
      // A company may have linked the channel while Discord answered.
      await lockConnection(tx, connection.id);
      await checkNotCustomerChannel(tx, input.channelId);

      const [row] = previous
        ? await tx
            .update(discordChannels)
            .set(values)
            .where(eq(discordChannels.id, previous.id))
            .returning(channelColumns)
        : await tx
            .insert(discordChannels)
            .values({ ...values, orgId: member.orgId })
            .returning(channelColumns);

      const saved = found(row, 'Discord channel');

      if (previous && previous.channelId !== saved.channelId) {
        await tx.delete(discordMessages).where(eq(discordMessages.configId, saved.id));
      }

      await liveSignal(tx, member.orgId, 'discord');

      return saved;
    }).catch((error: unknown) => {
      if (uniqueViolation(error) === 'operation_discord_channels_team_channel_key') {
        throw conflict('The team posts to this channel already');
      }

      throw error;
    });
  });

const removeTeamChannel = writes(PERMISSIONS.discordManage)
  .route({ summary: 'Stop a team posting to a Discord channel; its cards stay in Discord' })
  .input(z.object({ id: Id }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const [removed] = await tx
      .delete(discordChannels)
      .where(eq(discordChannels.id, input.id))
      .returning({ id: discordChannels.id });

    await liveSignal(tx, member.orgId, 'discord');

    return found(removed, 'Discord channel');
  });

/** Posts a hello to the channel, so a member sees the bot can post there. */
const sendTestMessage = writesThroughCore(PERMISSIONS.discordManage)
  .route({ summary: "Post a test message to a team's Discord channel" })
  .input(z.object({ id: Id }))
  .output(TeamChannel)
  .handler(async ({ input, context: { member } }) => {
    const { channel, connection, teamName } = await withOrg(member.orgId, async (tx) => {
      const row = await getChannel(tx, input.id);

      const [team] = await tx
        .select({ name: teams.name })
        .from(teams)
        .where(eq(teams.id, row.teamId));

      return {
        channel: row,
        connection: await getConnection(tx, row.connectionId),
        teamName: team?.name ?? 'this team',
      };
    });

    await asBot(member.orgId, connection, channel.id, (token) =>
      createMessage(
        token,
        channel.channelId,
        testMessage(teamName, channel.channelName),
        `test:${channel.id}:${Date.now()}`,
      ),
    );

    return recordSent(member.orgId, channel.id);
  });

export const channelProcedures = {
  channels,
  teamChannels,
  saveTeamChannel,
  removeTeamChannel,
  sendTestMessage,
};
