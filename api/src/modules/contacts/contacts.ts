import type { DeliveredEvent } from '@erxes/plugin-sdk';
import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg } from '#/db/client.ts';
import { projects, tasks, triages } from '#/db/schema.ts';
import { inOrder } from '#/lib/sequence.ts';

// Tasks, projects and triage requests point at core's customers and
// companies. When core merges or deletes one, these follow, as in the old
// plugin.

export const CONTACT_EVENTS = [
  'core.customer.merged',
  'core.customer.deleted',
  'core.company.merged',
  'core.company.deleted',
] as const;

const Merged = z.object({ mergedIds: z.array(z.string()).min(1) });

const RECORDS = [tasks, projects, triages] as const;

/** Applies one delivered contact event in its organisation; other events are ignored. */
export const applyContactEvent = (event: DeliveredEvent) => {
  const [, kind, verb] = event.type.split('.');
  const subject = event.data.subject;

  if (!subject || (kind !== 'customer' && kind !== 'company')) return Promise.resolve(0);

  const column = kind === 'customer' ? 'customerId' : 'companyId';

  return withOrg(event.organizationId, async (tx) => {
    let changed = 0;

    // Three tables, one statement each, in one transaction.
    await inOrder(RECORDS, async (table) => {
      const rows =
        verb === 'merged'
          ? await tx
              .update(table)
              .set({ [column]: subject.id })
              .where(inArray(table[column], Merged.parse(event.data.payload).mergedIds))
              .returning({ id: table.id })
          : verb === 'deleted'
            ? await tx
                .update(table)
                .set({ [column]: null })
                .where(eq(table[column], subject.id))
                .returning({ id: table.id })
            : [];

      changed += rows.length;
    });

    return changed;
  });
};
