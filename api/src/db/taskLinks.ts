import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  check,
  foreignKey,
  index,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { id } from './columns.ts';
import { tasks } from './schema.ts';
import { table } from './table.ts';

// What ties tasks to each other and to members, beside the parent link on the task itself.

/** How two tasks relate: `blocks` (task blocks related), `related`, `duplicate` (task duplicates related). */
export const RELATION_TYPES = ['blocks', 'related', 'duplicate'] as const;

/** `<table>.(org_id, <column>)` → a task, removed with it. */
const taskKey = (name: string, orgId: AnyPgColumn, taskId: AnyPgColumn) =>
  foreignKey({
    name: `operation_${name}_fkey`,
    columns: [orgId, taskId],
    foreignColumns: [tasks.orgId, tasks.id],
  }).onDelete('cascade');

/** One relation per pair of tasks, whichever way round it was made. */
export const taskRelations = table(
  'task_relations',
  {
    id: id(),
    orgId: text().notNull(),
    taskId: text().notNull(),
    relatedId: text().notNull(),
    type: text({ enum: RELATION_TYPES }).notNull(),
    createdBy: text(),
    createdAt: timestamp({ withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (t) => [
    taskKey('task_relations_task', t.orgId, t.taskId),
    taskKey('task_relations_related', t.orgId, t.relatedId),
    uniqueIndex('operation_task_relations_pair_key').on(
      sql`least(${t.taskId}, ${t.relatedId})`,
      sql`greatest(${t.taskId}, ${t.relatedId})`,
    ),
    index('operation_task_relations_task_idx').on(t.taskId),
    index('operation_task_relations_related_idx').on(t.relatedId),
    check(
      'operation_task_relations_type_check',
      sql`${t.type} in ('blocks', 'related', 'duplicate')`,
    ),
    check('operation_task_relations_self_check', sql`${t.taskId} <> ${t.relatedId}`),
  ],
);

/** Members told when a task they follow changes: its creator, assignees, and who subscribed. */
export const taskSubscribers = table(
  'task_subscribers',
  {
    taskId: text().notNull(),
    memberId: text().notNull(),
    orgId: text().notNull(),
    createdAt: timestamp({ withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'operation_task_subscribers_pkey', columns: [t.taskId, t.memberId] }),
    taskKey('task_subscribers_task', t.orgId, t.taskId),
    index('operation_task_subscribers_member_idx').on(t.orgId, t.memberId),
  ],
);
