import { and, eq } from 'drizzle-orm';
import { type Tx, withOrg } from '#/db/client.ts';
import {
  discordChannels,
  discordConnections,
  discordMembers,
  discordMessages,
} from '#/db/discord.ts';
import { ACCOUNT_PATH } from './accounts.ts';
import { buildCard, type Activity } from './card.ts';
import { CardBusy, forget, postCard, type Target, updateCard } from './cards.ts';
import { deleteMessage, isRetryable } from './client.ts';
import { linkingConnection } from './linking.ts';
import { membershipOf } from './membership.ts';
import { channelMentionOf } from './mention.ts';
import { Delivery } from './queue.ts';
import { cardRecordOf, type LoadedRecord, loadRecord, memberNames, teamNames } from './record.ts';
import { markSent, readToken, recordFailure } from './store.ts';

// The `discord.deliver` job: one event for one team channel. The record's first event posts its
// card; later ones edit the card and reply to it with one line. Safe to repeat: a job that already
// applied changes nothing, and Discord's nonce keeps a retried post from posting twice.

/** The channel, its connection, the record and its card, or null when there is nothing to do. */
const load = async (tx: Tx, job: Delivery) => {
  const [channel] = await tx
    .select()
    .from(discordChannels)
    .where(eq(discordChannels.id, job.channelConfigId));

  if (!channel?.isActive || !channel.events.includes(job.event)) return null;

  const [connection] = await tx
    .select()
    .from(discordConnections)
    .where(eq(discordConnections.id, channel.connectionId));

  if (connection?.status !== 'active') return null;

  const [message] = await tx
    .select()
    .from(discordMessages)
    .where(
      and(
        eq(discordMessages.recordId, job.recordId),
        eq(discordMessages.channelId, channel.channelId),
      ),
    );

  return {
    channel,
    connection,
    message: message ?? null,
    record: await loadRecord(tx, job.recordId),
  };
};

type Loaded = NonNullable<Awaited<ReturnType<typeof load>>>;

type Post = Loaded & Target;

/** The record was deleted: its card goes too. */
const removeCard = async (post: Post) => {
  if (!post.message) return;

  if (post.message.messageId) {
    await deleteMessage(post.token, post.channel.channelId, post.message.messageId);
  }

  await forget(post.orgId, post.message.id);
};

/**
 * How the reply names the assignee: a mention when their linked account is in the server, or the
 * account page when they linked none and members can link one.
 */
const assigneeOf = async (post: Post, userId: string) => {
  const { link, linking } = await withOrg(post.orgId, async (tx) => {
    const [linked] = await tx
      .select({ discordUserId: discordMembers.discordUserId })
      .from(discordMembers)
      .where(eq(discordMembers.userId, userId));

    return { link: linked, linking: await linkingConnection(tx) };
  });

  if (!link) {
    return { linkAccountUrl: linking ? `${post.connection.webOrigin}${ACCOUNT_PATH}` : null };
  }

  const { inServer } = await membershipOf(post.orgId, [post.connection], [link.discordUserId]);

  return { assigneeMention: inServer.get(link.discordUserId) ? link.discordUserId : null };
};

/** The card and reply for the event, with the record as it stands. */
const payloadsOf = async (post: Post, job: Delivery, record: LoadedRecord) => {
  const assigneeId = record.kind === 'task' ? record.row.assigneeId : null;
  const names = await memberNames(post.orgId, [job.actorId, job.assigneeId, assigneeId]);

  const activity: Activity = {
    event: job.event,
    actorName: (job.actorId && names.get(job.actorId)) || 'erxes',
    assigneeName: job.assigneeId ? (names.get(job.assigneeId) ?? 'Unknown member') : null,
    reason: job.reason,
    teams: job.move && (await teamNames(post.orgId, job.move)),
    channelMention: channelMentionOf(post.channel, job.event),
    ...(job.event === 'taskAssigned' && job.assigneeId
      ? await assigneeOf(post, job.assigneeId)
      : {}),
  };

  const card = await cardRecordOf(post.orgId, record, names, post.connection.webOrigin);

  return { activity, card };
};

/**
 * A channel of the team the task left keeps its card: edited once into a grey snapshot, with the
 * old team in its author line and where it went, and a reply. Its row goes, so no later event
 * touches it.
 */
const keepMovedCard = async (post: Post, job: Delivery, record: LoadedRecord) => {
  const { message } = post;

  if (!message?.messageId || !job.move) return;

  const { activity, card } = await payloadsOf(post, job, record);

  const snapshot = buildCard(
    {
      ...card,
      teamName: activity.teams?.from ?? card.teamName,
      state: 'moved',
      movedTo: activity.teams?.to ?? 'another team',
    },
    activity,
  );

  const updated = await updateCard(
    post,
    { id: message.id, messageId: message.messageId },
    snapshot,
    {
      repost: false,
    },
  );

  if (updated === 'updated') await forget(post.orgId, message.id);
};

const send = async (post: Post, job: Delivery) => {
  const { record, message } = post;

  if (!record) {
    await removeCard(post);

    return;
  }

  if (job.move && post.channel.teamId === job.move.fromTeamId) {
    await keepMovedCard(post, job, record);

    return;
  }

  // The record moved to another team before this job ran. The move already took or handed over
  // this channel's card, and the new team's channels hear of it, so a late job posts nothing.
  if (record.row.teamId !== post.channel.teamId) return;

  const { activity, card } = await payloadsOf(post, job, record);
  const payloads = buildCard(card, activity);

  if (message?.messageId) {
    await updateCard(post, { id: message.id, messageId: message.messageId }, payloads);

    return;
  }

  // A new card posts its reply too when the reply pings someone or asks the assignee to link an
  // account: the card itself never mentions anyone.
  const reply =
    activity.channelMention || activity.assigneeMention || activity.linkAccountUrl
      ? payloads.reply
      : undefined;

  if ((await postCard(post, payloads.card, reply)) === 'exists') {
    throw new CardBusy();
  }
};

/** Runs one `discord.deliver` job for `orgId`; throws to have core retry it. */
export const deliver = async (orgId: string, jobId: string, payload: unknown) => {
  const job = Delivery.parse(payload);
  const loaded = await withOrg(orgId, (tx) => load(tx, job));

  if (!loaded || (loaded.message?.lastJobId === jobId && loaded.message.messageId)) return;

  const token = await readToken(orgId, loaded.connection.botTokenSecretId);

  const post: Post = {
    ...loaded,
    orgId,
    jobId,
    token,
    recordId: job.recordId,
    channelId: loaded.channel.channelId,
    configId: loaded.channel.id,
  };

  try {
    await send(post, job);
  } catch (error) {
    if (error instanceof CardBusy) throw error;

    await recordFailure(
      orgId,
      { connectionId: loaded.connection.id, channelConfigId: loaded.channel.id },
      error,
    );

    if (isRetryable(error)) throw error;

    return;
  }

  if (loaded.record) await markSent(orgId, loaded.channel.id);
};
