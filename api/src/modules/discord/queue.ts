import { enqueueJob } from '@erxes/plugin-sdk';
import { and, arrayOverlaps, eq } from 'drizzle-orm';
import { z } from 'zod';
import { JOBS } from '#/jobNames.ts';
import type { Tx } from '#/db/client.ts';
import { DISCORD_CARD_EVENTS, discordChannels } from '#/db/discord.ts';
import { discordReports } from '#/db/discordCustomers.ts';
import { inOrder } from '#/lib/sequence.ts';
import type { DiscordEvent } from './card.ts';

// What a task or triage change asks of Discord, queued in the change's own transaction: one
// `discord.deliver` job per active team channel that posts the event (`deliver.ts`).

/** The teams a task moved between. */
const Move = z.object({ fromTeamId: z.string(), toTeamId: z.string() });

/**
 * A `discord.deliver` job's payload: the event, and what it names besides the record. A `taskMoved`
 * job for a channel of the team the task left (`move.fromTeamId`) turns its card into a snapshot.
 */
export const Delivery = z.object({
  channelConfigId: z.string(),
  recordId: z.string(),
  event: z.enum(DISCORD_CARD_EVENTS),
  actorId: z.string().nullable(),
  assigneeId: z.string().nullable(),
  reason: z.string().nullable(),
  move: Move.nullable().default(null),
});

export type Delivery = z.infer<typeof Delivery>;

export type DiscordHappening = {
  event: DiscordEvent;
  assigneeId?: string | null;
  reason?: string | null;
  move?: z.infer<typeof Move>;
};

/** The events a record reported from a customer channel replies there with. */
const CUSTOMER_EVENTS = [
  'triageAccepted',
  'triageDeclined',
  'taskAssigned',
  'taskCompleted',
  'taskReopened',
  'taskCancelled',
] as const satisfies DiscordEvent[];

/** A `discord.customer` job's payload: the event, and the assignee or reason it names. */
export const CustomerUpdate = z.object({
  recordId: z.string(),
  event: z.enum(CUSTOMER_EVENTS),
  assigneeId: z.string().nullable(),
  reason: z.string().nullable(),
});

const isCustomerEvent = (
  happening: DiscordHappening,
): happening is DiscordHappening & { event: (typeof CUSTOMER_EVENTS)[number] } =>
  CUSTOMER_EVENTS.some((event) => event === happening.event);

/**
 * A record someone reported from a customer channel: its updates are replied there. The job
 * checks the channel still belongs to the record's company.
 */
const queueCustomerUpdates = async (
  tx: Tx,
  record: { orgId: string; id: string; updatedAt: Date },
  happenings: DiscordHappening[],
) => {
  const updates = happenings.filter(isCustomerEvent);

  if (updates.length === 0) return;

  const [reported] = await tx
    .select({ id: discordReports.id })
    .from(discordReports)
    .where(eq(discordReports.recordId, record.id));

  if (!reported) return;

  await inOrder(updates, (happening) =>
    enqueueJob(tx, {
      orgId: record.orgId,
      name: JOBS.discordCustomer,
      payload: {
        recordId: record.id,
        event: happening.event,
        assigneeId: happening.assigneeId ?? null,
        reason: happening.reason ?? null,
      } satisfies z.infer<typeof CustomerUpdate>,
      dedupeKey: `customer:${record.id}:${happening.event}:${record.updatedAt.getTime()}`,
    }),
  );
};

/**
 * Queues each event for the team's channels that post it. A team with no such channel costs one
 * query. The key names the change (the record's update time), so a repeat adds nothing.
 */
export const queueDiscord = async (
  tx: Tx,
  record: { orgId: string; id: string; teamId: string; updatedAt: Date },
  actor: { userId?: string },
  happenings: DiscordHappening[],
) => {
  if (happenings.length === 0) return;

  const configs = await tx
    .select({ id: discordChannels.id, events: discordChannels.events })
    .from(discordChannels)
    .where(
      and(
        eq(discordChannels.teamId, record.teamId),
        eq(discordChannels.isActive, true),
        arrayOverlaps(
          discordChannels.events,
          happenings.map((happening) => happening.event),
        ),
      ),
    );

  const deliveries = configs.flatMap((config) =>
    happenings
      .filter((happening) => config.events.includes(happening.event))
      .map((happening) => ({ configId: config.id, happening })),
  );

  await inOrder(deliveries, ({ configId, happening }) =>
    queueDelivery(tx, configId, record, actor, happening),
  );
  await queueCustomerUpdates(tx, record, happenings);
};

/** One `discord.deliver` job: `happening` for the record's card in the channel `configId`. */
export const queueDelivery = (
  tx: Tx,
  configId: string,
  record: { orgId: string; id: string; updatedAt: Date },
  actor: { userId?: string },
  happening: DiscordHappening,
) =>
  enqueueJob(tx, {
    orgId: record.orgId,
    name: JOBS.discordDeliver,
    payload: {
      channelConfigId: configId,
      recordId: record.id,
      event: happening.event,
      actorId: actor.userId ?? null,
      assigneeId: happening.assigneeId ?? null,
      reason: happening.reason ?? null,
      move: happening.move ?? null,
    } satisfies Delivery,
    dedupeKey: `${configId}:${record.id}:${happening.event}:${record.updatedAt.getTime()}`,
  });
