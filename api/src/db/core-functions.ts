import { sql } from 'drizzle-orm';
import { PLUGIN } from '#/config.ts';
import { inOrder } from '#/lib/sequence.ts';
import type { Tx } from './client.ts';

// Core's functions for plugins in the shared database. They run in the
// plugin's own transaction, so an event or signal exists only if the change
// commits.

export type EventInput = {
  orgId: string;
  type: string;
  payload: Record<string, unknown>;
  /** The customer or company it is about: it then shows on that record's timeline. */
  subject?: { type: 'customer' | 'company'; id: string } | null;
  summary?: string;
  link?: string;
  /** Team members to notify; the event type is the notification kind. */
  notify?: { userIds: string[]; title: string; body?: string; link?: string };
  dedupeKey?: string;
  actorUserId?: string;
  entity?: { type: string; id: string };
};

export const publishEvent = async (tx: Tx, event: EventInput) => {
  const notify = event.notify?.userIds.length ? JSON.stringify(event.notify) : null;

  await tx.execute(sql`
    select core_publish_event(
      p_org_id => ${event.orgId},
      p_source => ${PLUGIN},
      p_type => ${event.type},
      p_payload => ${JSON.stringify(event.payload)}::jsonb,
      p_subject_type => ${event.subject?.type ?? null},
      p_subject_id => ${event.subject?.id ?? null},
      p_summary => ${event.summary ?? null},
      p_link => ${event.link ?? null},
      p_notify => ${notify}::jsonb,
      p_dedupe_key => ${event.dedupeKey ?? null},
      p_actor_user_id => ${event.actorUserId ?? null},
      p_entity_type => ${event.entity?.type ?? null},
      p_entity_id => ${event.entity?.id ?? null}
    )
  `);
};

export type AuditTarget = {
  type: string;
  id: string;
  label?: string;
  /** What changed, as `{ field: [before, after] }`. */
  changes?: Record<string, unknown>;
};

/**
 * One entry per target in the organisation's audit log (owners see it under
 * Settings): for changes people must account for, such as deleting a record or
 * changing who is in a team. `action` is one of `AUDIT`. The entries commit
 * only with the change.
 */
export const recordAudit = (
  tx: Tx,
  actor: { orgId: string; userId: string },
  action: string,
  ...targets: AuditTarget[]
) =>
  // One after another: each entry chains to the one before it in the log.
  inOrder(targets, (target) =>
    tx.execute(sql`
      select core_record_audit(
        p_org_id => ${actor.orgId},
        p_source => ${PLUGIN},
        p_action => ${action},
        p_actor_user_id => ${actor.userId},
        p_target_type => ${target.type},
        p_target_id => ${target.id},
        p_target_label => ${target.label ?? null},
        p_changes => ${target.changes ? JSON.stringify(target.changes) : null}::jsonb
      )
    `),
  );

/** Open screens listening with `useLiveSignal('operation', topics)` refetch. */
export const liveSignal = async (tx: Tx, orgId: string, ...topics: string[]) => {
  const values = [...new Set(topics)].map((topic) => sql`(${topic})`);

  if (values.length === 0) return;

  await tx.execute(
    sql`select core_live_signal(${orgId}, ${PLUGIN}, topic) from (values ${sql.join(values, sql`, `)}) as signal(topic)`,
  );
};

/** The subject of a record that may belong to a customer or company. */
export const subjectOf = (record: { customerId: string | null; companyId: string | null }) => {
  if (record.customerId) return { type: 'customer' as const, id: record.customerId };

  if (record.companyId) return { type: 'company' as const, id: record.companyId };

  return null;
};
