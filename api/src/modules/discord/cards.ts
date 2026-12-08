import { and, eq, isNull, lt, or } from 'drizzle-orm';
import { withOrg } from '#/db/client.ts';
import { type DISCORD_AUDIENCES, discordMessages } from '#/db/discord.ts';
import { createMessage, editMessage, isMissingMessage, type MessagePayload } from './client.ts';

// Posting a card, and editing it with a reply: the steps the delivery jobs share. A job claims the
// card's row before it posts, so two jobs never post the same message twice.

/** A post another job started; after this long it counts as abandoned and is taken over. */
const CLAIM_MS = 60_000;

/** Another job is posting this message right now; core retries this one after it. */
export class CardBusy extends Error {
  constructor() {
    super('Another job is posting this Discord message');
    this.name = 'CardBusy';
  }
}

/** Where a message goes: the record (or pull request key) in a channel, for one team's config. */
export type Target = {
  orgId: string;
  jobId: string;
  token: string;
  recordId: string;
  channelId: string;
  configId: string;
  audience?: (typeof DISCORD_AUDIENCES)[number];
};

/**
 * Claims the message's row for this job: a new row, or one whose post was abandoned. Null when
 * the message is posted already; `CardBusy` while another job posts it.
 */
const claim = (target: Target) =>
  withOrg(target.orgId, async (tx) => {
    const key = and(
      eq(discordMessages.recordId, target.recordId),
      eq(discordMessages.channelId, target.channelId),
    );

    const now = new Date();

    const [created] = await tx
      .insert(discordMessages)
      .values({
        orgId: target.orgId,
        recordId: target.recordId,
        channelId: target.channelId,
        configId: target.configId,
        audience: target.audience ?? 'team',
        claimedAt: now,
      })
      .onConflictDoNothing()
      .returning();

    if (created) return created;

    const [taken] = await tx
      .update(discordMessages)
      .set({ claimedAt: now, configId: target.configId })
      .where(
        and(
          key,
          isNull(discordMessages.messageId),
          or(
            isNull(discordMessages.claimedAt),
            lt(discordMessages.claimedAt, new Date(now.getTime() - CLAIM_MS)),
          ),
        ),
      )
      .returning();

    if (taken) return taken;

    const [current] = await tx
      .select({ messageId: discordMessages.messageId })
      .from(discordMessages)
      .where(key);

    if (current?.messageId) return null;

    throw new CardBusy();
  });

/** Saves the message once posted or edited, and the job that did it. */
const save = (target: Target, id: string, messageId: string) =>
  withOrg(target.orgId, (tx) =>
    tx
      .update(discordMessages)
      .set({ messageId, claimedAt: null, lastJobId: target.jobId, configId: target.configId })
      .where(eq(discordMessages.id, id)),
  );

/** Forgets the row: the message is gone, or later events must never touch it. */
export const forget = (orgId: string, id: string) =>
  withOrg(orgId, (tx) => tx.delete(discordMessages).where(eq(discordMessages.id, id)));

const replyTo = (target: Target, messageId: string, reply: MessagePayload) =>
  createMessage(
    target.token,
    target.channelId,
    { ...reply, message_reference: { message_id: messageId, fail_if_not_exists: false } },
    `${target.jobId}:reply`,
  );

/**
 * Posts the message for the first time, and `reply` to it when given (a reply that pings). The row
 * is saved only once both went, so a retry posts the same messages again under their nonces.
 */
export const postCard = async (
  target: Target,
  card: MessagePayload,
  reply?: MessagePayload,
): Promise<'posted' | 'exists'> => {
  const claimed = await claim(target);

  if (!claimed) return 'exists';

  try {
    const message = await createMessage(
      target.token,
      target.channelId,
      card,
      `${target.jobId}:card`,
    );

    if (reply) await replyTo(target, message.id, reply);

    await save(target, claimed.id, message.id);

    return 'posted';
  } catch (error) {
    await forget(target.orgId, claimed.id);

    throw error;
  }
};

/**
 * Edits the posted card and replies to it. A card deleted in Discord is posted again, unless
 * `repost` is false: then it answers `missing`.
 */
export const updateCard = async (
  target: Target,
  message: { id: string; messageId: string },
  { card, reply }: { card: MessagePayload; reply: MessagePayload },
  { repost = true }: { repost?: boolean } = {},
): Promise<'updated' | 'missing'> => {
  try {
    await editMessage(target.token, target.channelId, message.messageId, card);
  } catch (error) {
    if (!isMissingMessage(error)) throw error;

    await forget(target.orgId, message.id);

    if (repost) await postCard(target, card);

    return 'missing';
  }

  await replyTo(target, message.messageId, reply);
  await save(target, message.id, message.messageId);

  return 'updated';
};
