import { sql } from 'drizzle-orm';
import { withOrg } from '#/db/client.ts';
import { inOrder } from '#/lib/sequence.ts';
import { logger } from '#/logger.ts';
import { checkCycles } from './service.ts';

/**
 * One pass: each organisation in its own transaction, so one failing doesn't
 * stop the rest. A transaction-scoped lock per organisation keeps replicas
 * from checking the same one together. Nothing schedules it yet: core can't
 * tell a plugin which organisations installed it (MIGRATION.md, "Not ported").
 */
export const runCycleCheck = async (orgIds: readonly string[], now = new Date()) => {
  await inOrder(orgIds, async (orgId) => {
    try {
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
    } catch (error) {
      logger.error({ err: error, orgId }, 'cycle check failed');
    }
  });
};
