import { sql } from 'drizzle-orm';
import { check, index, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { id, timestamps } from './columns.ts';
import { table } from './table.ts';

// Standalone Operation's tables. Standalone lives on the `standalone` branch now; the tables
// stay so that no migration drops them.

/** The registry's row-level-security scope: `app.org_id` in its own transaction. */
export const REGISTRY_SCOPE = 'operation';

/**
 * The organisations Operation has served: core shows a transaction one
 * organisation's rows and can't list a plugin's installations. Row-level
 * security keys on `scope`, always `'operation'`, so only a transaction that
 * sets `app.org_id` to it (the registry's own) sees the rows. `subdomain` and
 * `name` are core's (`organizations.current`), kept fresh: standalone
 * Operation finds the organisation of `{subdomain}.operation.example.com` here.
 */
export const orgs = table(
  'orgs',
  {
    id: text().primaryKey(),
    scope: text().notNull().default(REGISTRY_SCOPE),
    subdomain: text(),
    name: text(),
    firstSeenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('operation_orgs_scope_check', sql.raw(`scope = '${REGISTRY_SCOPE}'`)),
    uniqueIndex('operation_orgs_subdomain_key')
      .on(t.subdomain)
      .where(sql`subdomain is not null`),
  ],
);

/**
 * Standalone sign-ins ("Sign in with erxes"). The browser holds only a
 * random secret; its SHA-256 finds the row. Core's tokens are sealed with
 * OPERATION_SESSION_SECRET, so the database alone yields none of them.
 */
export const webSessions = table(
  'web_sessions',
  {
    id: id(),
    orgId: text().notNull(),
    userId: text().notNull(),
    tokenHash: text().notNull(),
    accessToken: text().notNull(),
    /** When core's access token ends; the next request after it refreshes. */
    accessExpiresAt: timestamp({ withTimezone: true }).notNull(),
    /** Rotates on every refresh: core ends the family when an old one comes back. */
    refreshToken: text().notNull(),
    /** From core's userinfo at sign-in, for the header. */
    name: text(),
    email: text(),
    picture: text(),
    /** The organisation's subdomain in erxes. */
    organization: text(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    lastSeenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('operation_web_sessions_org_token_key').on(t.orgId, t.tokenHash),
    index('operation_web_sessions_org_expiry_idx').on(t.orgId, t.expiresAt),
  ],
);
