import { and, asc, eq, inArray } from 'drizzle-orm';
import type express from 'express';
import { withOrg } from '#/db/client.ts';
import { discordConnections } from '#/db/discord.ts';
import { discordCustomerChannels } from '#/db/discordCustomers.ts';
import { logger } from '#/logger.ts';
import type { Answer } from '#/modules/public.ts';
import { queueCommandsSync } from './commands.ts';
import { companyTasks, tasksButton } from './companyTasks.ts';
import { ANSWER, answer, INTERACTION, Interaction, privately } from './interaction.ts';
import { REPORT_MODAL_ID, reportModal, submitReport } from './report.ts';
import { isSignedByDiscord } from './signature.ts';

// `POST /discord/interactions`: the slash commands, buttons and modals people use in a customer
// channel, which Discord sends to the address erxes set on the bot. Each is answered within
// Discord's three seconds from Operation's own tables: anything that needs Discord goes to a job.

const UNSIGNED: Answer = { status: 401, text: 'Invalid request signature' };

const NOT_LINKED = 'This channel is not linked to a company in erxes yet. Ask the team to link it.';

const FAILED = 'Something went wrong. Try again in a moment.';

const parsed = (body: string) => {
  try {
    return Interaction.safeParse(JSON.parse(body)).data;
  } catch {
    return undefined;
  }
};

type CustomerChannel = typeof discordCustomerChannels.$inferSelect;

/**
 * The connection Discord signed with, and the customer channel the interaction came from (a
 * thread counts as the channel it is under). Undefined when no connection's key verifies it.
 */
const verified = (orgId: string, interaction: Interaction, req: express.Request, body: string) =>
  withOrg(orgId, async (tx) => {
    const [connection] = await tx
      .select()
      .from(discordConnections)
      .where(
        and(
          eq(discordConnections.applicationId, interaction.application_id),
          interaction.guild_id ? eq(discordConnections.guildId, interaction.guild_id) : undefined,
        ),
      )
      .orderBy(asc(discordConnections.createdAt))
      .limit(1);

    const headers = {
      signature: req.get('x-signature-ed25519') ?? '',
      timestamp: req.get('x-signature-timestamp') ?? '',
    };

    if (!connection || !isSignedByDiscord(connection.publicKey, headers, body)) return undefined;

    if (interaction.type === INTERACTION.ping || !interaction.guild_id) {
      return { channel: undefined };
    }

    await queueCommandsSync(tx, orgId, connection);

    const ids = [interaction.channel_id, interaction.channel?.parent_id].filter(
      (id): id is string => Boolean(id),
    );

    const [channel] =
      ids.length === 0
        ? []
        : await tx
            .select()
            .from(discordCustomerChannels)
            .where(
              and(
                inArray(discordCustomerChannels.channelId, ids),
                eq(discordCustomerChannels.connectionId, connection.id),
              ),
            )
            .limit(1);

    return { channel };
  });

/** A `/tasks` page: a new private message, or the list a button updates. */
const tasksPage = async (
  orgId: string,
  channel: CustomerChannel,
  view: Parameters<typeof companyTasks>[2],
) => answer(await withOrg(orgId, (tx) => companyTasks(tx, channel, view)));

const command = (orgId: string, interaction: Interaction, channel: CustomerChannel) => {
  const name = interaction.data?.name;
  const sub = interaction.data?.options?.find((option) => option.type === 1)?.name;

  if (name === 'triage' && sub === 'new') return reportModal;

  if (name === 'tasks') {
    return tasksPage(orgId, channel, { filter: 'open', page: 0, type: ANSWER.message });
  }

  return privately('This command is not supported.');
};

const dispatch = (
  orgId: string,
  interaction: Interaction,
  channel: CustomerChannel,
): Answer | Promise<Answer> => {
  switch (interaction.type) {
    case INTERACTION.command:
      return command(orgId, interaction, channel);
    case INTERACTION.component: {
      const target = tasksButton(interaction.data?.custom_id);

      return target
        ? tasksPage(orgId, channel, { ...target, type: ANSWER.updateMessage })
        : privately('This button is not supported.');
    }

    case INTERACTION.modalSubmit:
      return interaction.data?.custom_id === REPORT_MODAL_ID
        ? submitReport(orgId, interaction, channel)
        : privately('This form is not supported.');
    default:
      return privately('This action is not supported.');
  }
};

/** Verifies the interaction and answers it. */
export const interactions = async (
  orgId: string,
  req: express.Request,
  body: string,
): Promise<Answer> => {
  const interaction = parsed(body);

  if (!interaction) return UNSIGNED;

  const found = await verified(orgId, interaction, req, body);

  if (!found) return UNSIGNED;

  if (interaction.type === INTERACTION.ping) return answer({ type: ANSWER.pong });

  if (!found.channel) return privately(NOT_LINKED);

  try {
    return await dispatch(orgId, interaction, found.channel);
  } catch (error) {
    logger.error(
      { err: error, orgId, interactionType: interaction.type },
      'could not answer a Discord interaction',
    );

    return privately(FAILED);
  }
};
