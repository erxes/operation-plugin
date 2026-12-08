import type { DeliveredEvent } from '@erxes/plugin-sdk';
import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { type Tx, withOrg } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { discordCustomerChannels } from '#/db/discordCustomers.ts';
import { projects, tasks, triages } from '#/db/schema.ts';
import { inOrder } from '#/lib/sequence.ts';

// Tasks, projects and triage requests point at core's customers and
// companies. When core merges or deletes one, these follow, as in the old
// plugin, and so do a company's Discord customer channels.

export const CONTACT_EVENTS = [
  'core.customer.merged',
  'core.customer.deleted',
  'core.company.merged',
  'core.company.deleted',
] as const;

const Merged = z.object({ mergedIds: z.array(z.string()).min(1) });

const RECORDS = [tasks, projects, triages] as const;

/**
 * A company's Discord channels follow it: to the company it merged into, or away with it. A channel
 * belongs to one company, so a merge never makes two rows for one channel.
 */
const followCompany = async (
  tx: Tx,
  event: DeliveredEvent,
  verb: string | undefined,
  companyId: string,
) => {
  const rows =
    verb === 'merged'
      ? await tx
          .update(discordCustomerChannels)
          .set({ companyId })
          .where(
            inArray(discordCustomerChannels.companyId, Merged.parse(event.data.payload).mergedIds),
          )
          .returning({ id: discordCustomerChannels.id })
      : verb === 'deleted'
        ? await tx
            .delete(discordCustomerChannels)
            .where(eq(discordCustomerChannels.companyId, companyId))
            .returning({ id: discordCustomerChannels.id })
        : [];

  if (rows.length > 0) await liveSignal(tx, event.organizationId, 'discord');

  return rows.length;
};

/** Applies one delivered contact event in its organisation; other events are ignored. */
export const applyContactEvent = (event: DeliveredEvent) => {
  const [, kind, verb] = event.type.split('.');
  const { subjectId } = event.data;

  if (!subjectId || (kind !== 'customer' && kind !== 'company')) return Promise.resolve(0);

  const column = kind === 'customer' ? 'customerId' : 'companyId';

  return withOrg(event.organizationId, async (tx) => {
    let changed = 0;

    // Three tables, one statement each, in one transaction.
    await inOrder(RECORDS, async (table) => {
      const rows =
        verb === 'merged'
          ? await tx
              .update(table)
              .set({ [column]: subjectId })
              .where(inArray(table[column], Merged.parse(event.data.payload).mergedIds))
              .returning({ id: table.id })
          : verb === 'deleted'
            ? await tx
                .update(table)
                .set({ [column]: null })
                .where(eq(table[column], subjectId))
                .returning({ id: table.id })
            : [];

      changed += rows.length;
    });

    if (kind === 'company') changed += await followCompany(tx, event, verb, subjectId);

    return changed;
  });
};
