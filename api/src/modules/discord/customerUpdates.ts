import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { type Tx, withOrg } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { discordConnections } from '#/db/discord.ts';
import {
  discordCustomerChannels,
  discordCustomerThreads,
  discordReports,
} from '#/db/discordCustomers.ts';
import { teamKey } from '#/modules/teams/service.ts';
import { createMessage, isRetryable } from './client.ts';
import { originalMessage } from './commandApi.ts';
import { CustomerUpdate } from './queue.ts';
import { type LoadedRecord, loadRecord, memberNames } from './record.ts';
import { readToken, recordFailure } from './store.ts';
import { cut, escapeMarkdown } from './text.ts';

// A reported record's thread in its customer channel. `discord.anchor` keeps the confirmation's
// message id once Discord has posted it; `discord.customer` replies to it with each update,
// mentioning the reporter. Updates go only to the channel the report came from, and only while
// that channel belongs to the record's company.

const Anchor = z.object({ recordId: z.string(), applicationId: z.string(), token: z.string() });

const threadOf = async (tx: Tx, recordId: string) => {
  const [thread] = await tx
    .select()
    .from(discordCustomerThreads)
    .where(eq(discordCustomerThreads.recordId, recordId));

  return thread;
};

const connectionOf = async (tx: Tx, id: string) => {
  const [connection] = await tx
    .select()
    .from(discordConnections)
    .where(eq(discordConnections.id, id));

  return connection?.status === 'active' ? connection : undefined;
};

/** The `discord.anchor` job: reads the confirmation Discord posted and keeps its id. */
export const anchorThread = async (orgId: string, payload: unknown) => {
  const job = Anchor.parse(payload);

  const loaded = await withOrg(orgId, async (tx) => {
    const thread = await threadOf(tx, job.recordId);

    if (!thread || thread.messageId) return undefined;

    const [channel] = await tx
      .select({ connectionId: discordCustomerChannels.connectionId })
      .from(discordCustomerChannels)
      .where(eq(discordCustomerChannels.id, thread.customerChannelId));

    const connection = channel && (await connectionOf(tx, channel.connectionId));

    return connection && { thread, connection };
  });

  if (!loaded) return;

  // Until Discord has the answer, it has no message: the job throws and core tries again.
  const message = await originalMessage(
    await readToken(orgId, loaded.connection.botTokenSecretId),
    job,
  );

  await withOrg(orgId, (tx) =>
    tx
      .update(discordCustomerThreads)
      .set({ messageId: message.id })
      .where(eq(discordCustomerThreads.id, loaded.thread.id)),
  );
};

type Update = z.infer<typeof CustomerUpdate>;

/**
 * The report's channel, connection and record, with its thread: a report from before threads
 * existed gets one here. Undefined when the update goes nowhere.
 */
const load = (orgId: string, job: Update) =>
  withOrg(orgId, async (tx) => {
    const [report] = await tx
      .select()
      .from(discordReports)
      .where(eq(discordReports.recordId, job.recordId));

    const record = report && (await loadRecord(tx, job.recordId));

    if (!report || !record) return undefined;

    const [channel] = await tx
      .select()
      .from(discordCustomerChannels)
      .where(eq(discordCustomerChannels.channelId, report.channelId));

    if (!channel || channel.companyId !== record.row.companyId) return undefined;

    const connection = await connectionOf(tx, channel.connectionId);

    if (!connection) return undefined;

    await tx
      .insert(discordCustomerThreads)
      .values({
        orgId,
        recordId: job.recordId,
        customerChannelId: channel.id,
        channelId: channel.channelId,
        reporterId: report.discordUserId,
      })
      .onConflictDoNothing();

    const thread = await threadOf(tx, job.recordId);

    return thread && { channel, connection, record, thread };
  });

/** The update in the customer's words: the report by its title, the task by its key. */
const describeUpdate = (job: Update, record: LoadedRecord, assigneeName: string | null) => {
  const title = escapeMarkdown(cut(record.row.name, 100));
  const label = record.kind === 'task' ? `${teamKey(record.teamName)}-${record.row.number}` : '';

  switch (job.event) {
    case 'triageAccepted':
      return `✅ Your report **${title}** was accepted as **${label}**.`;
    case 'triageDeclined':
      return `⛔ Your report **${title}** was declined.`;
    case 'taskAssigned':
      return `👤 **${label} · ${title}** is now handled by **${escapeMarkdown(assigneeName ?? 'a team member')}**.`;
    case 'taskCompleted':
      return `🎉 **${label} · ${title}** is done.`;
    case 'taskReopened':
      return `🔄 **${label} · ${title}** was reopened and is being worked on again.`;
    case 'taskCancelled':
      return `🚫 **${label} · ${title}** was cancelled.`;
  }
};

type Loaded = NonNullable<Awaited<ReturnType<typeof load>>>;

const replyOf = async (orgId: string, job: Update, loaded: Loaded) => {
  const names =
    job.event === 'taskAssigned' && job.assigneeId
      ? await memberNames(orgId, [job.assigneeId])
      : new Map<string, string>();

  const assigneeName = (job.assigneeId && names.get(job.assigneeId)) || null;
  const reason = job.event === 'triageDeclined' ? job.reason?.trim() : '';
  const { reporterId, messageId } = loaded.thread;

  return {
    content: cut(
      [
        `<@${reporterId}> ${describeUpdate(job, loaded.record, assigneeName)}`,
        ...(reason ? [`> ${escapeMarkdown(reason)}`] : []),
      ].join('\n'),
      2000,
    ),
    allowed_mentions: { parse: [], users: [reporterId] },
    ...(messageId && { message_reference: { message_id: messageId, fail_if_not_exists: false } }),
  };
};

/** The reply went: the thread remembers the job, and the channel's error clears. */
const markReplied = (orgId: string, loaded: Loaded, jobId: string) =>
  withOrg(orgId, async (tx) => {
    await tx
      .update(discordCustomerThreads)
      .set({ lastJobId: jobId })
      .where(eq(discordCustomerThreads.id, loaded.thread.id));
    await tx
      .update(discordCustomerChannels)
      .set({ lastError: null })
      .where(eq(discordCustomerChannels.id, loaded.channel.id));
    await liveSignal(tx, orgId, 'discord');
  });

/** The `discord.customer` job: replies to the report's thread with one update. */
export const updateCustomer = async (orgId: string, jobId: string, payload: unknown) => {
  const job = CustomerUpdate.parse(payload);
  const loaded = await load(orgId, job);

  if (!loaded || loaded.thread.lastJobId === jobId) return;

  try {
    const token = await readToken(orgId, loaded.connection.botTokenSecretId);

    await createMessage(
      token,
      loaded.channel.channelId,
      await replyOf(orgId, job, loaded),
      `${jobId}:customer`,
    );
  } catch (error) {
    await recordFailure(
      orgId,
      { connectionId: loaded.connection.id, customerChannelId: loaded.channel.id },
      error,
    );

    if (isRetryable(error)) throw error;

    return;
  }

  await markReplied(orgId, loaded, jobId);
};
