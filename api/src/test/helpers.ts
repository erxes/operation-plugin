import type { PluginMember } from '@erxes/plugin-sdk';
import { sql } from 'drizzle-orm';
import { PERMISSIONS } from '#/core.ts';
import { withOrg } from '#/db/client.ts';
import type { CoreCaller } from '#/standalone/installed.ts';

const ALL = Object.values(PERMISSIONS);

/** A member of `orgId` holding `permissions` (all of the plugin's by default). */
export const memberOf = (
  orgId: string,
  userId = `user-${orgId}`,
  permissions: string[] = ALL,
): PluginMember => ({
  userId,
  orgId,
  role: 'member',
  permissions,
  can: (action) => permissions.includes(action),
  tier: 'pro',
  access: 'full',
  canChange: () => true,
});

/** Core for tests that never reach it. */
export const noCore: CoreCaller = {
  forOrg: () => {
    throw new Error('this test does not reach core');
  },
};

/** Call options for `call(procedure, input, as(member))`; `core` answers for core. */
export const as = (member: PluginMember, core = noCore) => ({ context: { member, core } });

/** A fresh organisation id, so test cases don't see each other's rows. */
export const newOrg = () => `org-${Math.random().toString(36).slice(2, 10)}`;

type Published = {
  type: string;
  payload: Record<string, unknown>;
  subject_type: string | null;
  subject_id: string | null;
  summary: string | null;
  notify: { userIds: string[]; title: string } | null;
  entity_type: string | null;
  entity_id: string | null;
};

/** What the plugin published through `core_publish_event`, oldest first. */
export const eventsOf = async (orgId: string, type?: string) =>
  (
    await withOrg(orgId, (tx) =>
      tx.execute<Published>(
        sql`select * from test_core_events ${type ? sql`where type = ${type}` : sql``} order by id`,
      ),
    )
  ).rows;

type Audited = {
  action: string;
  actor_user_id: string;
  target_type: string;
  target_id: string;
  target_label: string | null;
  changes: Record<string, unknown> | null;
};

/** What the plugin wrote to the audit log through `core_record_audit`, oldest first. */
export const auditOf = async (orgId: string) =>
  (
    await withOrg(orgId, (tx) =>
      tx.execute<Audited>(sql`select * from test_core_audit order by id`),
    )
  ).rows;

export const signalsOf = async (orgId: string) =>
  (
    await withOrg(orgId, (tx) =>
      tx.execute<{ topic: string }>(sql`select topic from test_core_signals order by id`),
    )
  ).rows.map((row) => row.topic);
