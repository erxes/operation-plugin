import { sql } from 'drizzle-orm';
import { withOrg } from '#/db/client.ts';
import { logger } from '#/logger.ts';
import { checkCycles } from './service.ts';

/**
 * Ends one organisation's cycles that are past, and starts the due ones, in one transaction. A
 * transaction-scoped lock keeps replicas from checking the same organisation together; the one
 * that misses it does nothing. A failure throws, so core's job retries it.
 */
export const checkOrgCycles = async (orgId: string, now = new Date()) => {
  const result = await withOrg(orgId, async (tx) => {
    const [lock] = await tx
      .execute<{ locked: boolean }>(
        sql`select pg_try_advisory_xact_lock(hashtext(${`operation:cycles:${orgId}`})) as locked`,
      )
      .then((rows) => rows.rows);

    return lock?.locked ? checkCycles(tx, now) : null;
  });

  if (result && (result.ended || result.started)) {
    logger.info({ orgId, ...result }, 'cycles checked');
  }
};
