import { and, eq, sql } from 'drizzle-orm';
import { withAllOrgs, withOrg } from '#/db/client.ts';
import { cycles, teams } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { checkCycles } from './service.ts';

const EVERY_MS = 15 * 60 * 1000;

/**
 * Organisations with open cycles in teams that use them. The only read across
 * organisations; a transaction-scoped lock keeps replicas from running together.
 */
const organisationsToCheck = () =>
  withAllOrgs(async (tx) => {
    const [lock] = await tx
      .execute<{ locked: boolean }>(
        sql`select pg_try_advisory_xact_lock(hashtext('operation:cycles')) as locked`,
      )
      .then((result) => result.rows);

    if (!lock?.locked) return [];

    const rows = await tx
      .selectDistinct({ orgId: cycles.orgId })
      .from(cycles)
      .innerJoin(teams, eq(teams.id, cycles.teamId))
      .where(and(eq(cycles.isCompleted, false), eq(teams.cycleEnabled, true)));

    return rows.map((row) => row.orgId);
  });

/** One pass: each organisation in its own transaction, so one failing doesn't stop the rest. */
export const runCycleCheck = async () => {
  for (const orgId of await organisationsToCheck()) {
    try {
      const result = await withOrg(orgId, (tx) => checkCycles(tx, orgId));

      if (result.ended || result.started) logger.info({ orgId, ...result }, 'cycles checked');
    } catch (error) {
      logger.error({ err: error, orgId }, 'cycle check failed');
    }
  }
};

/** Starts the check now and every 15 minutes; returns the stop function. */
export const scheduleCycleCheck = () => {
  const run = () => void runCycleCheck().catch((error: unknown) => logger.error(error));
  const timer = setInterval(run, EVERY_MS);

  timer.unref();
  run();

  return () => clearInterval(timer);
};
