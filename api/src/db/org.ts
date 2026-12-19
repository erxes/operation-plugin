import { jsonb, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { timestamps } from './columns.ts';
import { table } from './table.ts';

// The organisation's own rows: its settings, and the automation actions it has run.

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
