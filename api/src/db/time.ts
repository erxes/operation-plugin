import { sql } from 'drizzle-orm';
import { check, foreignKey, index, integer, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { date, id, timestamps } from './columns.ts';
import { tasks } from './schema.ts';
import { table } from './table.ts';

// Time spent on tasks, as Jira's work log and ClickUp's timer keep it: a member logs what they
// spent, or starts a timer that logs it when it stops.

/** A stretch of a member's work on a task. While its timer runs it has no `seconds` yet. */
export const timeEntries = table(
  'time_entries',
  {
    id: id(),
    orgId: text().notNull(),
    taskId: text().notNull(),
    /** Who did the work; a lead may log it for someone else. */
    memberId: text().notNull(),
    startedAt: date().notNull(),
    /** Null while the timer runs. */
    seconds: integer(),
    note: text(),
    createdBy: text(),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      name: 'operation_time_entries_task_fkey',
      columns: [t.orgId, t.taskId],
      foreignColumns: [tasks.orgId, tasks.id],
    }).onDelete('cascade'),
    // One running timer per member: starting another stops it first.
    uniqueIndex('operation_time_entries_running_key')
      .on(t.orgId, t.memberId)
      .where(sql`${t.seconds} is null`),
    index('operation_time_entries_task_idx').on(t.taskId, t.startedAt.desc()),
    index('operation_time_entries_member_idx').on(t.orgId, t.memberId, t.startedAt),
    index('operation_time_entries_org_started_idx').on(t.orgId, t.startedAt),
    check('operation_time_entries_seconds_check', sql`${t.seconds} is null or ${t.seconds} > 0`),
  ],
);
