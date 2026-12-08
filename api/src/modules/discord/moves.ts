import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { discordChannels, discordMessages } from '#/db/discord.ts';
import { inOrder } from '#/lib/sequence.ts';
import { queueCardRemoval } from './cleanup.ts';
import { queueDelivery, queueDiscord } from './queue.ts';

// A task moved to another team, in the move's own transaction. A channel both teams post to keeps
// its card, now the new team's. A channel only the old team posts to keeps a grey snapshot when it
// posts `taskMoved`, and loses the card otherwise. The new team's channels hear of the move.

type Moved = { orgId: string; id: string; teamId: string; updatedAt: Date };

const channelsOf = (tx: Tx, teamId: string) =>
  tx
    .select({
      id: discordChannels.id,
      channelId: discordChannels.channelId,
      events: discordChannels.events,
      isActive: discordChannels.isActive,
    })
    .from(discordChannels)
    .where(eq(discordChannels.teamId, teamId));

export const queueMove = async (
  tx: Tx,
  task: Moved,
  fromTeamId: string,
  actor: { userId?: string },
) => {
  const move = { fromTeamId, toTeamId: task.teamId };
  const left = await channelsOf(tx, fromTeamId);
  const joined = new Map((await channelsOf(tx, task.teamId)).map((each) => [each.channelId, each]));

  await inOrder(left, async (channel) => {
    const shared = joined.get(channel.channelId);

    if (!shared) return;

    await tx
      .update(discordMessages)
      .set({ configId: shared.id })
      .where(
        and(
          eq(discordMessages.recordId, task.id),
          eq(discordMessages.channelId, channel.channelId),
        ),
      );
  });

  const leaving = left.filter((channel) => !joined.has(channel.channelId));

  const keeping = leaving.filter(
    (channel) => channel.isActive && channel.events.includes('taskMoved'),
  );

  const posted = keeping.length
    ? await tx
        .select({ channelId: discordMessages.channelId })
        .from(discordMessages)
        .where(
          and(
            eq(discordMessages.recordId, task.id),
            inArray(
              discordMessages.channelId,
              keeping.map((channel) => channel.channelId),
            ),
            isNotNull(discordMessages.messageId),
          ),
        )
    : [];

  const snapshots = keeping.filter((channel) =>
    posted.some((row) => row.channelId === channel.channelId),
  );

  await inOrder(snapshots, (channel) =>
    queueDelivery(tx, channel.id, task, actor, { event: 'taskMoved', move }),
  );
  await queueCardRemoval(
    tx,
    task.orgId,
    task.id,
    leaving.filter((channel) => !snapshots.includes(channel)).map((channel) => channel.channelId),
  );
  await queueDiscord(tx, task, actor, [{ event: 'taskMoved', move }]);
};
