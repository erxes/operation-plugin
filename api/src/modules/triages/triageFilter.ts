import type { FilterFields } from '@erxes/plugin-sdk/filter';
import { sql } from 'drizzle-orm';
import { triages } from '#/db/schema.ts';

/**
 * What the triage list's bar can filter by (`ui/src/triages/useTriageFields.ts`), compiled by
 * core's `compileFilter`. Customer and company rules compare ids as member rules do.
 */
export const TRIAGE_FILTER_FIELDS = {
  'subject.name': { type: 'text', expr: triages.name },
  'subject.priority': { type: 'select', expr: sql`${triages.priority}::text` },
  'subject.createdBy': { type: 'member', expr: triages.createdBy },
  'subject.tagIds': { type: 'tags', expr: triages.tagIds },
  'subject.customerId': { type: 'member', expr: triages.customerId },
  'subject.companyId': { type: 'member', expr: triages.companyId },
  'subject.createdAt': { type: 'date', expr: triages.createdAt },
  'subject.updatedAt': { type: 'date', expr: triages.updatedAt },
} satisfies FilterFields;
