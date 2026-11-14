import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { settings } from '#/db/schema.ts';
import { refused, reads, writes } from '#/orpc.ts';

const isZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });

    return true;
  } catch {
    return false;
  }
};

/** The organisation's settings, defaults until a member saves them. */
export const settingsOf = async (tx: Tx, orgId: string) => {
  const [row] = await tx.select().from(settings).where(eq(settings.orgId, orgId));

  return { timezone: row?.timezone ?? 'UTC' };
};

/** Who is signed in and what they may change: the UI hides what they can't do. */
const me = reads().handler(({ context: { member } }) => ({
  userId: member.userId,
  permissions: member.permissions.filter((action) => action.startsWith('operation.')),
  canChange: member.canChange(),
}));

const get = reads().handler(({ context: { tx, member } }) => settingsOf(tx, member.orgId));

const update = writes(PERMISSIONS.settingsManage)
  .input(z.object({ timezone: z.string().trim().min(1).max(64) }))
  .handler(async ({ input, context: { tx, member } }) => {
    if (!isZone(input.timezone)) throw refused(`${input.timezone} is not a time zone`);

    await tx
      .insert(settings)
      .values({ orgId: member.orgId, timezone: input.timezone })
      .onConflictDoUpdate({ target: settings.orgId, set: { timezone: input.timezone } });

    return settingsOf(tx, member.orgId);
  });

export const settingsProcedures = { me, get, update };
