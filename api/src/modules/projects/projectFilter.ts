import type { FilterFields } from '@erxes/plugin-sdk/filter';
import { sql } from 'drizzle-orm';
import { orgDay } from '#/db/orgDay.ts';
import { projects } from '#/db/schema.ts';

/**
 * What the projects list's bar can filter by (`ui/src/modules/projects/useProjectFields.ts`), compiled by
 * core's `compileFilter`. Status and priority are numbers the bar picks as text.
 */
export const PROJECT_FILTER_FIELDS = {
  'subject.name': { type: 'text', expr: projects.name },
  'subject.status': { type: 'select', expr: sql`${projects.status}::text` },
  'subject.priority': { type: 'select', expr: sql`${projects.priority}::text` },
  'subject.health': { type: 'select', expr: projects.health },
  'subject.leadId': { type: 'member', expr: projects.leadId },
  'subject.memberIds': { type: 'member', expr: projects.memberIds, array: true },
  'subject.teamIds': { type: 'select', expr: projects.teamIds, array: true },
  'subject.tagIds': { type: 'tags', expr: projects.tagIds },
  'subject.customerId': { type: 'customer', expr: projects.customerId },
  'subject.companyId': { type: 'company', expr: projects.companyId },
  'subject.startDate': { type: 'date', expr: orgDay(projects.startDate), dateOnly: true },
  'subject.targetDate': { type: 'date', expr: orgDay(projects.targetDate), dateOnly: true },
  'subject.createdAt': { type: 'date', expr: orgDay(projects.createdAt), dateOnly: true },
  'subject.updatedAt': { type: 'date', expr: orgDay(projects.updatedAt), dateOnly: true },
} satisfies FilterFields;
