import { randomUUID } from 'node:crypto';
import { enqueueJob } from '@erxes/plugin-sdk';
import { and, count, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import { JOBS } from '#/jobNames.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import { discordMembers } from '#/db/discord.ts';
import {
  type discordCustomerChannels,
  discordCustomerThreads,
  discordReports,
} from '#/db/discordCustomers.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import type { Answer } from '#/modules/public.ts';
import { firstStatusOf } from '#/modules/statuses/statuses.ts';
import { createTask } from '#/modules/tasks/service.ts';
import { getTeam } from '#/modules/teams/service.ts';
import { createTriage } from '#/modules/triages/service.ts';
import {
  ANSWER,
  answer,
  type DiscordReporter,
  type Interaction,
  modalValue,
  privately,
  userOf,
} from './interaction.ts';
import { cut, escapeMarkdown } from './text.ts';

// `/triage new` in a customer channel: a modal asks for the report, and its submit makes a triage
// request for the channel's team and company (a backlog task when the team takes no triage),
// attributed to the reporter's linked member. The confirmation Operation answers with is the
// report's thread in the channel: later updates reply to it.

export const REPORT_MODAL_ID = 'operation:triage-new';

/** A Discord account may report this many times an hour. */
const HOURLY_LIMIT = 10;

const LIMITS = { title: 200, details: 2000 };

/** The modal's priorities, as Operation numbers them (1 is the most urgent). */
const PRIORITIES = [
  { label: 'Critical', value: '1' },
  { label: 'High', value: '2' },
  { label: 'Medium', value: '3' },
  { label: 'Minor', value: '4' },
  { label: 'No priority', value: '0' },
];

/** The modal `/triage new` opens: Title, Details and Priority, each in a label. */
export const reportModal = answer({
  type: ANSWER.modal,
  data: {
    custom_id: REPORT_MODAL_ID,
    title: 'New triage',
    components: [
      {
        type: 18,
        label: 'Title',
        component: {
          type: 4,
          custom_id: 'title',
          style: 1,
          required: true,
          max_length: LIMITS.title,
          placeholder: 'What went wrong?',
        },
      },
      {
        type: 18,
        label: 'Details',
        component: {
          type: 4,
          custom_id: 'details',
          style: 2,
          required: false,
          max_length: LIMITS.details,
          placeholder: 'Steps to reproduce, what you expected, links…',
        },
      },
      {
        type: 18,
        label: 'Priority',
        description: 'How urgent is it?',
        component: {
          type: 3,
          custom_id: 'priority',
          placeholder: 'No priority',
          required: false,
          min_values: 0,
          max_values: 1,
          options: PRIORITIES,
        },
      },
    ],
  },
});

const Submitted = z.object({
  title: z.string().trim().min(1).max(LIMITS.title),
  details: z.string().trim().max(LIMITS.details),
  priority: z.enum(['', '0', '1', '2', '3', '4']).transform((value) => Number(value || 0)),
});

/**
 * The details as a description: one paragraph per line, as the task editor keeps them. The
 * editor loads only blocks that have an id, and shows anything else as text.
 */
const descriptionOf = (details: string) =>
  details
    ? JSON.stringify(
        details.split('\n').map((text) => ({
          id: randomUUID(),
          type: 'paragraph',
          props: {},
          content: text ? [{ type: 'text', text, styles: {} }] : [],
          children: [],
        })),
      )
    : null;

type CustomerChannel = typeof discordCustomerChannels.$inferSelect;

type Report = {
  interaction: Interaction;
  reporter: DiscordReporter;
  channel: CustomerChannel;
  guildId: string;
  fields: z.infer<typeof Submitted>;
};

const reportsInLastHour = async (tx: Tx, discordUserId: string) => {
  const [row] = await tx
    .select({ n: count() })
    .from(discordReports)
    .where(
      and(
        eq(discordReports.discordUserId, discordUserId),
        gt(discordReports.createdAt, new Date(Date.now() - 60 * 60 * 1000)),
      ),
    );

  return row?.n ?? 0;
};

/** The request, or a backlog task when the team takes no triage, made as the linked member. */
const createRecord = async (tx: Tx, orgId: string, report: Report) => {
  const [linked] = await tx
    .select({ userId: discordMembers.userId })
    .from(discordMembers)
    .where(eq(discordMembers.discordUserId, report.reporter.id));

  const actor = { orgId, ...(linked && { userId: linked.userId }) };
  const team = await getTeam(tx, report.channel.teamId);

  const fields = {
    teamId: team.id,
    name: report.fields.title,
    description: descriptionOf(report.fields.details),
    priority: report.fields.priority,
    companyId: report.channel.companyId,
  };

  if (team.triageEnabled) return createTriage(tx, actor, fields);

  return createTask(tx, actor, {
    ...fields,
    statusId: (await firstStatusOf(tx, team.id, STATUS_TYPES.backlog))?.id,
  });
};

/** Records the report and its thread, and queues the job that reads the confirmation's id. */
const keepReport = async (tx: Tx, orgId: string, report: Report, recordId: string) => {
  const { interaction, reporter, channel } = report;

  await tx.insert(discordReports).values({
    orgId,
    recordId,
    connectionId: channel.connectionId,
    guildId: report.guildId,
    channelId: channel.channelId,
    discordUserId: reporter.id,
    username: reporter.username,
    displayName: reporter.global_name ?? null,
  });

  await tx.insert(discordCustomerThreads).values({
    orgId,
    recordId,
    customerChannelId: channel.id,
    channelId: channel.channelId,
    reporterId: reporter.id,
  });

  await enqueueJob(tx, {
    orgId,
    name: JOBS.discordAnchor,
    payload: { recordId, applicationId: interaction.application_id, token: interaction.token },
    dedupeKey: `anchor:${recordId}`,
  });
};

/** The visible confirmation: it mentions the reporter, and only them. */
const confirmation = (report: Report) => {
  const { title, priority } = report.fields;
  const label = PRIORITIES.find((each) => each.value === String(priority))?.label;
  const level = priority && label ? ` · ${label} priority` : '';

  return answer({
    type: ANSWER.message,
    data: {
      content: cut(
        `📥 <@${report.reporter.id}> reported **${escapeMarkdown(title)}**${level}\n-# Updates on this report will be posted here.`,
        2000,
      ),
      allowed_mentions: { parse: [], users: [report.reporter.id] },
    },
  });
};

/** The modal's submit: makes the report in the channel's team, or says why it can't. */
export const submitReport = async (
  orgId: string,
  interaction: Interaction,
  channel: CustomerChannel,
): Promise<Answer> => {
  const reporter = userOf(interaction);
  const components = interaction.data?.components;

  const submitted = Submitted.safeParse({
    title: modalValue(components, 'title'),
    details: modalValue(components, 'details'),
    priority: modalValue(components, 'priority'),
  });

  if (!reporter || !interaction.guild_id) {
    return privately('Report from your company channel on Discord.');
  }

  if (!submitted.success) return privately('Give the report a title, and keep it short.');

  const report: Report = {
    interaction,
    reporter,
    channel,
    guildId: interaction.guild_id,
    fields: submitted.data,
  };

  return withOrg(orgId, async (tx) => {
    if ((await reportsInLastHour(tx, reporter.id)) >= HOURLY_LIMIT) {
      return privately('You reported many issues in the last hour. Try again later.');
    }

    const record = await createRecord(tx, orgId, report);

    await keepReport(tx, orgId, report, record.id);

    return confirmation(report);
  });
};
