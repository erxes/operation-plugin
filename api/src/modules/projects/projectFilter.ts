import type { FilterFields } from '@erxes/plugin-sdk/filter';
import { sql } from 'drizzle-orm';
import { projects } from '#/db/schema.ts';

/**
 * What the projects list's bar can filter by (`ui/src/projects/useProjectFields.ts`), compiled by
 * core's `compileFilter`. Status and priority are numbers the bar picks as text. Customer and
 * company rules compare ids as member rules do.
 */
export const PROJECT_FILTER_FIELDS = {
  'subject.name': { type: 'text', expr: projects.name },
  'subject.status': { type: 'select', expr: sql`${projects.status}::text` },
  'subject.priority': { type: 'select', expr: sql`${projects.priority}::text` },
  'subject.leadId': { type: 'member', expr: projects.leadId },
  'subject.memberIds': { type: 'member', expr: projects.memberIds, array: true },
  'subject.teamIds': { type: 'select', expr: projects.teamIds, array: true },
  'subject.tagIds': { type: 'tags', expr: projects.tagIds },
  'subject.customerId': { type: 'member', expr: projects.customerId },
  'subject.companyId': { type: 'member', expr: projects.companyId },
  'subject.startDate': { type: 'date', expr: projects.startDate, dateOnly: true },
  'subject.targetDate': { type: 'date', expr: projects.targetDate, dateOnly: true },
  'subject.createdAt': { type: 'date', expr: projects.createdAt },
  'subject.updatedAt': { type: 'date', expr: projects.updatedAt },
} satisfies FilterFields;
