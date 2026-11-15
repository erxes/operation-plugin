import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { logger } from '#/logger.ts';
import { db, type Tx } from './client.ts';
import { orgs, REGISTRY_SCOPE } from './schema.ts';

/** What core says of an organisation (`organizations.current`): its address and name. */
export interface OrgFacts {
  subdomain: string;
  name: string;
}

/**
 * Runs `fn` in the registry's own short transaction: `app.org_id` is the
 * registry's scope, so row-level security shows `operation_orgs` and no
 * organisation's rows. Never nest it in an organisation's transaction.
 */
const withRegistry = <T>(fn: (tx: Tx) => Promise<T>) =>
  db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.org_id', ${REGISTRY_SCOPE}, true)`);

    return fn(tx);
  });

/** What this process last wrote per organisation: its facts, or `''` before core told it any. */
const written = new Map<string, string>();

const keyOf = (facts: OrgFacts | null) => (facts ? `${facts.subdomain}\n${facts.name}` : '');

/**
 * Records that Operation serves `orgId`, with core's facts when the caller
 * has them, so standalone Operation finds it by subdomain. Call it when a
 * member's request arrives, outside the request's transaction. It writes
 * only what is new: the first call per organisation and process, and facts
 * that changed (a renamed subdomain moves to its new owner). A failure is
 * logged and tried again on the next call, and never fails the request.
 */
export const registerOrg = async (orgId: string, facts: OrgFacts | null = null) => {
  const last = written.get(orgId);

  if (last !== undefined && (!facts || last === keyOf(facts))) return;

  try {
    await withRegistry(async (tx) => {
      if (facts) {
        await tx
          .update(orgs)
          .set({ subdomain: null })
          .where(and(eq(orgs.subdomain, facts.subdomain), ne(orgs.id, orgId)));
      }

      await tx
        .insert(orgs)
        .values({ id: orgId, ...facts })
        .onConflictDoUpdate({ target: orgs.id, set: { lastSeenAt: sql`now()`, ...facts } });
    });
    written.set(orgId, keyOf(facts));
  } catch (error) {
    logger.error({ err: error, orgId }, 'could not register the organisation');
  }
};

/** Every organisation Operation has served. */
export const registeredOrgs = () =>
  withRegistry(async (tx) => {
    const rows = await tx.select({ id: orgs.id }).from(orgs).orderBy(asc(orgs.id));

    return rows.map((row) => row.id);
  });

/** The organisation core last said has this subdomain, or null. */
export const orgOfSubdomain = (subdomain: string) =>
  withRegistry(async (tx) => {
    const [row] = await tx.select({ id: orgs.id }).from(orgs).where(eq(orgs.subdomain, subdomain));

    return row ?? null;
  });
