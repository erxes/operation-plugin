import { DrizzleQueryError, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { DatabaseError, Pool } from 'pg';
import { config, PLUGIN } from '#/config.ts';
import { logger } from '#/logger.ts';
import { settings } from './org.ts';
import * as schema from './schema.ts';

export const pool = new Pool({ connectionString: config.dataUrl, application_name: PLUGIN });

// A connection that breaks (Postgres restarted, a failover, a timeout) is dropped and replaced, and
// the query or transaction on it fails. Without a listener, its error would end the process. The
// pool listens only while a connection is idle, so each connection gets a listener of its own.
pool.on('connect', (client) => {
  client.on('error', (error) => {
    logger.error({ err: error }, 'database connection failed');
  });
});

// The pool repeats an idle connection's error, which the connection's own listener has logged.
pool.on('error', () => undefined);

export const db = drizzle({ client: pool, schema, casing: 'snake_case' });

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The constraint a failed write broke with Postgres error `code`, or undefined for any other. */
const violated = (code: string) => (error: unknown) => {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;

  return cause instanceof DatabaseError && cause.code === code ? cause.constraint : undefined;
};

/** The unique index a failed write hit (23505). */
export const uniqueViolation = violated('23505');

/** The exclusion constraint a failed write hit (23P01): its row overlaps another. */
export const exclusionViolation = violated('23P01');

/**
 * Runs `fn` in a transaction scoped to one organisation. Row-level security
 * shows and accepts only that organisation's rows, so queries carry no org
 * filter, and every query that touches a table goes through here. The
 * transaction keeps the organisation's time zone, so `current_date` is its
 * today: a filter's "due within the next 7 days" counts from it.
 */
export const withOrg = <T>(orgId: string, fn: (tx: Tx) => Promise<T>) =>
  db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
    await tx.execute(
      sql`select set_config('timezone', coalesce((select ${settings.timezone} from ${settings}), 'UTC'), true)`,
    );

    return fn(tx);
  });
