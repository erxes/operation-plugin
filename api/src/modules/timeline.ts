import type { EventInput } from '#/db/core-functions.ts';

// What happens to a task, project, cycle or triage request goes on its Activity tab in core
// (the manifest's `timelines`) as events published in the change's transaction. Notes on the
// tab are core's.

/** Who made the change: a member, or the plugin itself (the cycle job) with no `userId`. */
export type TimelineActor = { orgId: string; userId?: string; agentKeyId?: string };

/** An event before it names its record: what `about` completes. */
export type RecordEvent = Omit<EventInput, 'orgId' | 'payload'> & {
  payload?: Record<string, unknown>;
};

/**
 * `event` on the timeline of `entityType` `id`, done by `actor`. The payload starts with the
 * record's own flat fields, so an automation reads them as it reads the record.
 */
export const about = (
  actor: TimelineActor,
  record: { entityType: string; id: string; link: string; fields: Record<string, unknown> },
  { payload, ...event }: RecordEvent,
): EventInput => ({
  orgId: actor.orgId,
  actorUserId: actor.userId,
  agentKeyId: actor.agentKeyId,
  entityType: record.entityType,
  entityId: record.id,
  link: record.link,
  ...event,
  payload: { ...record.fields, ...payload },
});

/** The fields a timeline tells as "changed", and how it names them. */
export type TrackedFields<T> = readonly (readonly [keyof T & string, string])[];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** One changed event per field that changed: renamed, or the field with before and after. */
export const fieldChanges = <T extends { name: string }>(
  type: string,
  before: T,
  after: T,
  fields: TrackedFields<T>,
): RecordEvent[] => [
  ...(before.name === after.name
    ? []
    : [
        {
          type,
          payload: { field: 'name', before: before.name, after: after.name },
          summary: `Renamed ${before.name} to ${after.name}`,
        },
      ]),
  ...fields
    .filter(([field]) => !same(before[field], after[field]))
    .map(([field, label]) => ({
      type,
      payload: { field, before: before[field], after: after[field] },
      summary: `Changed the ${label} of ${after.name}`,
    })),
];
