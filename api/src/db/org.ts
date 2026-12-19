import { sql } from 'drizzle-orm';
import { jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { id, timestamps } from './columns.ts';
import { table } from './table.ts';

// The organisation's own rows: its settings, its tags, and the automation actions it has run.

/** Automation actions already run, by core's `Idempotency-Key`: a retry answers the same. */
export const actionRuns = table(
  'action_runs',
  {
    orgId: text().notNull(),
    key: text().notNull(),
    type: text().notNull(),
    output: jsonb().$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp({ withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ name: 'operation_action_runs_pkey', columns: [t.orgId, t.key] })],
);

/** One row per organisation. */
export const settings = table('settings', {
  orgId: text().primaryKey(),
  /** IANA zone the daily cycle check and charts use. */
  timezone: text().notNull().default('UTC'),
  ...timestamps,
});

/** Tags for tasks and projects: core's tags are for customers and companies. */
export const tags = table(
  'tags',
  {
    id: id(),
    orgId: text().notNull(),
    name: text().notNull(),
    color: text().notNull().default('#6B7280'),
    ...timestamps,
  },
  (t) => [uniqueIndex('operation_tags_org_name_key').on(t.orgId, sql`lower(${t.name})`)],
);
