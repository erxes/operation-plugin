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
  subjectType?: 'customer' | 'company' | null;
  subjectId?: string | null;
  summary?: string;
  link?: string;
  /** Team members to notify; the event type is the notification kind. */
  notify?: { userIds: string[]; title: string; body?: string; link?: string };
  dedupeKey?: string;
  actorUserId?: string;
  agentKeyId?: string;
  /** The record it is about (a `TIMELINES` type and its id): it shows on that record's timeline. */
  entityType?: string;
  entityId?: string;
};

/** Publishes the events in the order given, in one statement. */
export const publishEvents = async (tx: Tx, events: EventInput[]) => {
  if (events.length === 0) return;

  const rows = events.map((event) => ({
    ...event,
    notify: event.notify?.userIds.length ? event.notify : null,
  }));

  await tx.execute(sql`
    select core_publish_event(
      p_org_id => e->>'orgId',
      p_source => ${PLUGIN},
      p_type => e->>'type',
      p_payload => e->'payload',
      p_subject_type => e->>'subjectType',
      p_subject_id => e->>'subjectId',
      p_summary => e->>'summary',
      p_link => e->>'link',
      p_notify => nullif(e->'notify', 'null'::jsonb),
      p_dedupe_key => e->>'dedupeKey',
      p_actor_user_id => e->>'actorUserId',
      p_entity_type => e->>'entityType',
      p_entity_id => e->>'entityId',
      p_agent_key_id => e->>'agentKeyId'
    )
    from jsonb_array_elements(${JSON.stringify(rows)}::jsonb) with ordinality as events(e, n)
    order by n
  `);
};

export const publishEvent = (tx: Tx, event: EventInput) => publishEvents(tx, [event]);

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

/** The customer or company a record belongs to, to spread into an event. */
export const subjectOf = (record: { customerId: string | null; companyId: string | null }) => {
  if (record.customerId) return { subjectType: 'customer' as const, subjectId: record.customerId };

  if (record.companyId) return { subjectType: 'company' as const, subjectId: record.companyId };

  return { subjectType: null, subjectId: null };
};
