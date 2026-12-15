import { enqueueJob } from '@erxes/plugin-sdk';
import { and, eq, inArray, or, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { JOBS } from '#/jobNames.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import { discordChannels, discordConnections, discordMessages } from '#/db/discord.ts';
import {
  discordCustomerChannels,
  discordCustomerThreads,
  discordReports,
} from '#/db/discordCustomers.ts';
import { tasks, teams, triages } from '#/db/schema.ts';
import { inOrder } from '#/lib/sequence.ts';
import { teamKey } from '#/modules/teams/service.ts';
import { createMessage, deleteMessage, isRetryable } from './client.ts';
import { readToken, recordFailure } from './store.ts';
import { cut, escapeMarkdown } from './text.ts';

// The `discord.cleanup` job: cards that must go from team channels, and a deleted record's last
// word in its customer thread. Its payload names every message, because the rows that pointed at
// them go in the transaction that queues it. A thread's row stays until its reply went, so a
// repeat replies once.

/** A posted card to delete, and the channel config to blame when Discord refuses. */
const Card = z.object({
  connectionId: z.string(),
  configId: z.string(),
  channelId: z.string(),
  messageId: z.string(),
});

/** A deleted record's customer thread: the reply tells the reporter the team removed it. */
const Thread = z.object({
  recordId: z.string(),
  label: z.string(),
  name: z.string(),
  connectionId: z.string(),
  customerChannelId: z.string(),
  channelId: z.string(),
  messageId: z.string().nullable(),
  reporterId: z.string(),
});

const Cleanup = z.object({ cards: z.array(Card), threads: z.array(Thread) });

type Cleanup = z.infer<typeof Cleanup>;

/** The cards `where` picks: their rows go, and the posted ones are returned for the job. */
const takeCards = async (tx: Tx, where: SQL | undefined) => {
  const rows = await tx
    .select({
      id: discordMessages.id,
      configId: discordMessages.configId,
      channelId: discordMessages.channelId,
      messageId: discordMessages.messageId,
      connectionId: discordChannels.connectionId,
    })
    .from(discordMessages)
    .innerJoin(discordChannels, eq(discordChannels.id, discordMessages.configId))
    .where(and(eq(discordMessages.audience, 'team'), where));

  if (rows.length > 0) {
    await tx.delete(discordMessages).where(
      inArray(
        discordMessages.id,
        rows.map((row) => row.id),
      ),
    );
  }

  return rows.flatMap(({ id: _id, messageId, ...row }) =>
    messageId ? [{ ...row, messageId }] : [],
  );
};

/** The records' customer threads, with each record's label and name as the reply shows them. */
const threadsOf = async (tx: Tx, recordIds: string[]) => {
  const threads = await tx
    .select({
      recordId: discordCustomerThreads.recordId,
      connectionId: discordCustomerChannels.connectionId,
      customerChannelId: discordCustomerThreads.customerChannelId,
      channelId: discordCustomerThreads.channelId,
      messageId: discordCustomerThreads.messageId,
      reporterId: discordCustomerThreads.reporterId,
    })
    .from(discordCustomerThreads)
    .innerJoin(
      discordCustomerChannels,
      eq(discordCustomerChannels.id, discordCustomerThreads.customerChannelId),
    )
    .where(inArray(discordCustomerThreads.recordId, recordIds));

  if (threads.length === 0) return [];

  const ids = threads.map((thread) => thread.recordId);

  const taskRows = await tx
    .select({ id: tasks.id, number: tasks.number, name: tasks.name, teamName: teams.name })
    .from(tasks)
    .innerJoin(teams, eq(teams.id, tasks.teamId))
    .where(inArray(tasks.id, ids));

  const triageRows = await tx
    .select({ id: triages.id, number: triages.number, name: triages.name })
    .from(triages)
    .where(inArray(triages.id, ids));

  const labels = new Map<string, { label: string; name: string }>();

  for (const task of taskRows) {
    labels.set(task.id, { label: `${teamKey(task.teamName)}-${task.number}`, name: task.name });
  }

  for (const triage of triageRows) {
    labels.set(triage.id, { label: `Request #${triage.number}`, name: triage.name });
  }

  return threads.flatMap((thread) => {
    const record = labels.get(thread.recordId);

    return record ? [{ ...thread, ...record }] : [];
  });
};

const queueCleanup = async (tx: Tx, orgId: string, cleanup: Cleanup) => {
  if (cleanup.cards.length === 0 && cleanup.threads.length === 0) return;

  await enqueueJob(tx, { orgId, name: JOBS.discordCleanup, payload: cleanup });
};

/**
 * The records are being deleted: their cards go from team channels and their reporters hear of it.
 * Runs before the delete, in its transaction, while the records still have their labels.
 */
export const queueRemoval = async (tx: Tx, orgId: string, recordIds: string[]) => {
  if (recordIds.length === 0) return;

  const threads = await threadsOf(tx, recordIds);
  const cards = await takeCards(tx, inArray(discordMessages.recordId, recordIds));

  await tx.delete(discordReports).where(inArray(discordReports.recordId, recordIds));
  await queueCleanup(tx, orgId, { cards, threads });
};

/**
 * The team is being deleted with its channels, tasks and triage requests: the cards in its channels
 * go, and so do its records' reports, which have no foreign key to cascade by. Its customer
 * channels go with the team, so its reporters' threads end without a reply.
 */
export const queueTeamRemoval = async (tx: Tx, orgId: string, teamId: string) => {
  const cards = await takeCards(tx, eq(discordChannels.teamId, teamId));

  await tx
    .delete(discordReports)
    .where(
      or(
        inArray(
          discordReports.recordId,
          tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.teamId, teamId)),
        ),
        inArray(
          discordReports.recordId,
          tx.select({ id: triages.id }).from(triages).where(eq(triages.teamId, teamId)),
        ),
      ),
    );

  await queueCleanup(tx, orgId, { cards, threads: [] });
};

/** The record's cards in `channelIds` go: a task left the team that posts there. */
export const queueCardRemoval = async (
  tx: Tx,
  orgId: string,
  recordId: string,
  channelIds: string[],
) => {
  if (channelIds.length === 0) return;

  const cards = await takeCards(
    tx,
    and(eq(discordMessages.recordId, recordId), inArray(discordMessages.channelId, channelIds)),
  );

  await queueCleanup(tx, orgId, { cards, threads: [] });
};

const removalOf = (thread: z.infer<typeof Thread>) => ({
  content: cut(
    `<@${thread.reporterId}> 🗑 **${thread.label} · ${escapeMarkdown(cut(thread.name, 100))}** was removed by the team.`,
    2000,
  ),
  allowed_mentions: { parse: [], users: [thread.reporterId] },
  ...(thread.messageId && {
    message_reference: { message_id: thread.messageId, fail_if_not_exists: false },
  }),
});

/** The tokens of the active connections the job names; a broken or removed one is skipped. */
const tokensOf = async (orgId: string, cleanup: Cleanup) => {
  const ids = [...new Set([...cleanup.cards, ...cleanup.threads].map((each) => each.connectionId))];

  const active = await withOrg(orgId, (tx) =>
    tx
      .select({ id: discordConnections.id, secretId: discordConnections.botTokenSecretId })
      .from(discordConnections)
      .where(and(inArray(discordConnections.id, ids), eq(discordConnections.status, 'active'))),
  );

  const tokens = new Map<string, string>();

  await inOrder(active, async (connection) => {
    tokens.set(connection.id, await readToken(orgId, connection.secretId));
  });

  return tokens;
};

/** A refusal is kept on its channel; one worth retrying retries the job. */
const calling = async (
  orgId: string,
  target: { connectionId: string; channelConfigId?: string; customerChannelId?: string },
  run: () => Promise<unknown>,
) => {
  try {
    await run();
  } catch (error) {
    await recordFailure(orgId, target, error);

    if (isRetryable(error)) throw error;
  }
};

/** Runs one `discord.cleanup` job for `orgId`; throws to have core retry it. */
export const cleanUp = async (orgId: string, jobId: string, payload: unknown) => {
  const cleanup = Cleanup.parse(payload);
  const tokens = await tokensOf(orgId, cleanup);

  await inOrder(cleanup.cards, async (card) => {
    const token = tokens.get(card.connectionId);

    if (!token) return;

    await calling(orgId, { connectionId: card.connectionId, channelConfigId: card.configId }, () =>
      deleteMessage(token, card.channelId, card.messageId),
    );
  });

  if (cleanup.threads.length === 0) return;

  const pending = await withOrg(orgId, (tx) =>
    tx
      .select({ recordId: discordCustomerThreads.recordId })
      .from(discordCustomerThreads)
      .where(
        inArray(
          discordCustomerThreads.recordId,
          cleanup.threads.map((thread) => thread.recordId),
        ),
      ),
  );

  await inOrder(
    cleanup.threads.filter((thread) => pending.some((row) => row.recordId === thread.recordId)),
    async (thread) => {
      const token = tokens.get(thread.connectionId);

      if (token) {
        await calling(
          orgId,
          { connectionId: thread.connectionId, customerChannelId: thread.customerChannelId },
          () =>
            createMessage(
              token,
              thread.channelId,
              removalOf(thread),
              `${jobId}:removal:${thread.recordId}`,
            ),
        );
      }

      await withOrg(orgId, (tx) =>
        tx
          .delete(discordCustomerThreads)
          .where(eq(discordCustomerThreads.recordId, thread.recordId)),
      );
    },
  );
};
