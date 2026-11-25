import { z } from 'zod';
import { AUDIT, PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { recordAudit } from '#/db/core-functions.ts';
import { settings } from '#/db/schema.ts';
import { refused, reads, writes } from '#/orpc.ts';

/** Whether Intl knows `zone`, aliases such as `UTC` and `US/Eastern` included. */
const isZone = (zone: string) => {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone !== '';
  } catch {
    return false;
  }
};

const Settings = z.object({ timezone: z.string() });

/** The organisation's settings, defaults until a member saves them. */
export const settingsOf = async (tx: Tx) => {
  const [row] = await tx.select().from(settings);

  return { timezone: row?.timezone ?? 'UTC' };
};

/** Who is signed in and what they may change: the UI hides what they can't do. */
const me = reads(PERMISSIONS.teamView)
  .route({
    summary:
      "Get the signed-in member's id, Operation permissions, and whether they can change data",
  })
  .output(
    z.object({ userId: z.string(), permissions: z.array(z.string()), canChange: z.boolean() }),
  )
  .handler(({ context: { member } }) => ({
    userId: member.userId,
    permissions: member.permissions.filter((action) => action.startsWith('operation.')),
    canChange: member.canChange(),
  }));

const get = reads(PERMISSIONS.teamView)
  .route({ summary: "Get the organisation's Operation settings: its IANA time zone, default UTC" })
  .output(Settings)
  .handler(({ context: { tx } }) => settingsOf(tx));

const update = writes(PERMISSIONS.settingsManage)
  .route({ summary: "Set the organisation's IANA time zone; records audit when it changes" })
  .input(z.object({ timezone: z.string().trim().min(1).max(64) }))
  .output(Settings)
  .handler(async ({ input, context: { tx, member } }) => {
    if (!isZone(input.timezone)) throw refused(`${input.timezone} is not a time zone`);

    const before = await settingsOf(tx);

    if (before.timezone !== input.timezone) {
      await recordAudit(tx, member, AUDIT.settingsUpdated, {
        type: 'settings',
        id: member.orgId,
        label: 'Operation settings',
        changes: { timezone: [before.timezone, input.timezone] },
      });
    }

    await tx
      .insert(settings)
      .values({ orgId: member.orgId, timezone: input.timezone })
      .onConflictDoUpdate({ target: settings.orgId, set: { timezone: input.timezone } });

    return settingsOf(tx);
  });

export const settingsProcedures = { me, get, update };
