import { asc, eq, getTableColumns, inArray } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { core, PERMISSIONS } from '#/core.ts';
import { type Tx, uniqueViolation, withOrg } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { discordChannels } from '#/db/discord.ts';
import { discordCustomerChannels, discordCustomerThreads } from '#/db/discordCustomers.ts';
import { conflict, found, reads, refused, writes, writesThroughCore } from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';
import { getTeam } from '#/modules/teams/service.ts';
import { guildChannels, Snowflake } from './client.ts';
import { turnOnIfOff } from './commands.ts';
import { asBot, getConnection, lockConnection } from './store.ts';

// Settings › Discord › Customer channels: a company's channels and the team their reports go to.
// Linking one turns slash commands on when they are off.

const { orgId: _org, ...columns } = getTableColumns(discordCustomerChannels);

const CustomerChannel = createSelectSchema(discordCustomerChannels).omit({ orgId: true });

/** Linking up to this many channels at once. */
const LINK_LIMIT = 25;

const customerChannels = reads(PERMISSIONS.discordManage)
  .route({ summary: 'List the Discord channels linked to companies, by company and channel name' })
  .input(z.object({ connectionId: Id.optional() }))
  .output(z.array(CustomerChannel))
  .handler(({ input, context: { tx } }) =>
    tx
      .select(columns)
      .from(discordCustomerChannels)
      .where(
        input.connectionId
          ? eq(discordCustomerChannels.connectionId, input.connectionId)
          : undefined,
      )
      .orderBy(asc(discordCustomerChannels.companyId), asc(discordCustomerChannels.channelName)),
  );

/** Core knows the company. */
const checkCompany = async (orgId: string, companyId: string) => {
  await core
    .forOrg(orgId)
    .companies.get({ id: companyId })
    .catch(() => {
      throw refused('No such company');
    });
};

/** A team channel can't also be a customer channel: team cards must never reach a customer. */
const checkNotTeamChannels = async (tx: Tx, channelIds: string[]) => {
  const [used] = await tx
    .select({ channelId: discordChannels.channelId })
    .from(discordChannels)
    .where(inArray(discordChannels.channelId, channelIds))
    .limit(1);

  if (used) {
    throw refused(
      'A team posts its cards to this channel. Choose another channel, or remove it from the team first.',
    );
  }
};

/** The server's channels the bot sees, by id: each wanted one must be among them. */
const visibleChannels = async (orgId: string, connectionId: string, channelIds: string[]) => {
  const connection = await withOrg(orgId, (tx) => getConnection(tx, connectionId));

  const visible = await asBot(orgId, connection, undefined, (token) =>
    guildChannels(token, connection.guildId),
  );

  const names = new Map(visible.map((channel) => [channel.id, channel.name]));
  const missing = channelIds.filter((id) => !names.has(id));

  if (missing.length > 0) throw refused("The bot can't see one of these Discord channels");

  return { connection, names };
};

const asLinkConflict = (error: unknown) => {
  if (uniqueViolation(error) === 'operation_discord_customer_channels_channel_key') {
    throw conflict('One of these channels is linked already');
  }

  throw error;
};

const ChannelIds = z
  .array(Snowflake)
  .min(1)
  .max(LINK_LIMIT)
  .refine((ids) => new Set(ids).size === ids.length, 'A channel is listed twice');

/** Links channels to a company and its team: all of them, or none when one can't be. */
const linkCustomerChannels = writesThroughCore(PERMISSIONS.discordManage)
  .route({
    summary:
      'Link up to 25 Discord channels to a company and the team that receives its reports; all or none',
  })
  .input(z.object({ connectionId: Id, channelIds: ChannelIds, companyId: Id, teamId: Id }))
  .output(z.array(CustomerChannel))
  .handler(async ({ input, context: { member } }) => {
    await withOrg(member.orgId, async (tx) => {
      await getTeam(tx, input.teamId);
      await checkNotTeamChannels(tx, input.channelIds);
    });
    await checkCompany(member.orgId, input.companyId);

    const { connection, names } = await visibleChannels(
      member.orgId,
      input.connectionId,
      input.channelIds,
    );

    const linked = await withOrg(member.orgId, async (tx) => {
      // A team may have taken one of the channels while Discord answered.
      await lockConnection(tx, connection.id);
      await checkNotTeamChannels(tx, input.channelIds);

      const rows = await tx
        .insert(discordCustomerChannels)
        .values(
          input.channelIds.map((channelId) => ({
            orgId: member.orgId,
            connectionId: connection.id,
            channelId,
            channelName: names.get(channelId) ?? channelId,
            companyId: input.companyId,
            teamId: input.teamId,
          })),
        )
        .returning(columns);

      await liveSignal(tx, member.orgId, 'discord');

      return rows;
    }).catch(asLinkConflict);

    await turnOnIfOff(member.orgId, connection);

    return linked;
  });

/**
 * Changes a linked channel's company or team. A new company forgets the channel's report threads:
 * the old company's updates must not reach the new one.
 */
const saveCustomerChannel = writesThroughCore(PERMISSIONS.discordManage)
  .route({
    summary:
      "Change a linked Discord channel's company or team; a new company removes its report threads",
  })
  .input(z.object({ id: Id, companyId: Id, teamId: Id }))
  .output(CustomerChannel)
  .handler(async ({ input, context: { member } }) => {
    const previous = await withOrg(member.orgId, async (tx) => {
      const [row] = await tx
        .select()
        .from(discordCustomerChannels)
        .where(eq(discordCustomerChannels.id, input.id));

      const channel = found(row, 'Discord customer channel');

      await getTeam(tx, input.teamId);
      await checkNotTeamChannels(tx, [channel.channelId]);

      return channel;
    });

    await checkCompany(member.orgId, input.companyId);

    const { connection, names } = await visibleChannels(member.orgId, previous.connectionId, [
      previous.channelId,
    ]);

    const saved = await withOrg(member.orgId, async (tx) => {
      const [row] = await tx
        .update(discordCustomerChannels)
        .set({
          companyId: input.companyId,
          teamId: input.teamId,
          channelName: names.get(previous.channelId) ?? previous.channelName,
          lastError: null,
        })
        .where(eq(discordCustomerChannels.id, input.id))
        .returning(columns);

      if (previous.companyId !== input.companyId) {
        await tx
          .delete(discordCustomerThreads)
          .where(eq(discordCustomerThreads.customerChannelId, input.id));
      }

      await liveSignal(tx, member.orgId, 'discord');

      return found(row, 'Discord customer channel');
    });

    await turnOnIfOff(member.orgId, connection);

    return saved;
  });

const removeCustomerChannel = writes(PERMISSIONS.discordManage)
  .route({ summary: 'Unlink a Discord channel from its company; removes its report threads' })
  .input(z.object({ id: Id }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const [removed] = await tx
      .delete(discordCustomerChannels)
      .where(eq(discordCustomerChannels.id, input.id))
      .returning({ id: discordCustomerChannels.id });

    await liveSignal(tx, member.orgId, 'discord');

    return found(removed, 'Discord customer channel');
  });

export const customerChannelProcedures = {
  customerChannels,
  linkCustomerChannels,
  saveCustomerChannel,
  removeCustomerChannel,
};
