import type { DeliveredEvent, PluginMember } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { sql } from 'drizzle-orm';
import { PERMISSIONS } from '#/core.ts';
import { withOrg } from '#/db/client.ts';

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
  saas: false,
  bundles: [],
});

/** Call options for `call(procedure, input, as(member))`. */
export const as = (member: PluginMember) => ({ context: { member } });

/** How a call ended: `ok`, the procedure's error code and message, or `thrown` for any other error. */
export const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => ({ code: 'ok', message: '' }),
    (error: unknown) =>
      error instanceof ORPCError
        ? { code: String(error.code), message: error.message }
        : { code: 'thrown', message: String(error) },
  );

/** A fresh organisation id, so test cases don't see each other's rows. */
export const newOrg = () => `org-${Math.random().toString(36).slice(2, 10)}`;

/** A core event about a customer or company, as core delivers it to `/api/events`. */
export const delivered = (
  orgId: string,
  type: string,
  subject: { type: 'customer' | 'company'; id: string },
  payload: Record<string, unknown> = {},
): DeliveredEvent => {
  const now = new Date().toISOString();

  return {
    id: `event-${type}`,
    type,
    organizationId: orgId,
    createdAt: now,
    data: {
      id: `event-${type}`,
      source: 'core',
      type,
      version: 1,
      payload,
      summary: null,
      link: null,
      occurredAt: now,
      createdAt: now,
      subjectType: subject.type,
      subjectId: subject.id,
      entityType: null,
      entityId: null,
      actorType: 'system',
      actorId: null,
    },
  };
};

type Published = {
  type: string;
  payload: Record<string, unknown>;
  subject_type: string | null;
  subject_id: string | null;
  summary: string | null;
  notify: { userIds: string[]; title: string } | null;
  actor_user_id: string | null;
  agent_key_id: string | null;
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
