import type { FilterFields } from '@erxes/plugin-sdk/filter';
import { sql } from 'drizzle-orm';
import { orgDay } from '#/db/orgDay.ts';
import { triages } from '#/db/schema.ts';

/**
 * What the triage list's bar can filter by (`ui/src/modules/triages/useTriageFields.ts`), compiled by
 * core's `compileFilter`.
 */
export const TRIAGE_FILTER_FIELDS = {
  'subject.name': { type: 'text', expr: triages.name },
  'subject.priority': { type: 'select', expr: sql`${triages.priority}::text` },
  'subject.createdBy': { type: 'member', expr: triages.createdBy },
  'subject.tagIds': { type: 'tags', expr: triages.tagIds },
  'subject.customerId': { type: 'customer', expr: triages.customerId },
  'subject.companyId': { type: 'company', expr: triages.companyId },
  'subject.createdAt': { type: 'date', expr: orgDay(triages.createdAt), dateOnly: true },
  'subject.updatedAt': { type: 'date', expr: orgDay(triages.updatedAt), dateOnly: true },
} satisfies FilterFields;
