import { TIMELINES } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import type { Tx } from '#/db/client.ts';
import { publishEvent, publishEvents } from '#/db/core-functions.ts';
import type { cycles } from '#/db/schema.ts';
import {
  about,
  fieldChanges,
  type RecordEvent,
  type TimelineActor,
  type TrackedFields,
} from '#/modules/timeline.ts';

// What happens to a cycle, on its timeline (`operation.cycle`).

type Cycle = typeof cycles.$inferSelect;

/** The cycle's own page, where its timeline is. */
const cycleLink = (cycle: Pick<Cycle, 'id' | 'teamId'>) =>
  `/operation/team/${cycle.teamId}/cycles/${cycle.id}`;

const fieldsOf = ({
  orgId: _org,
  description: _text,
  statistics: _statistics,
  unfinishedTaskIds: _unfinished,
  id,
  ...cycle
}: Cycle) => ({ cycleId: id, ...cycle });

/** What events and audit entries call the cycle: its name, else its number. */
export const cycleLabel = (cycle: Pick<Cycle, 'name' | 'number'>) =>
  cycle.name ?? `Cycle ${cycle.number}`;

const aboutCycle = (actor: TimelineActor, cycle: Cycle, event: RecordEvent) =>
  about(
    actor,
    { entityType: TIMELINES.cycle, id: cycle.id, link: cycleLink(cycle), fields: fieldsOf(cycle) },
    event,
  );

export const publishCycleCreated = (tx: Tx, actor: TimelineActor, cycle: Cycle) =>
  publishEvent(
    tx,
    aboutCycle(actor, cycle, {
      type: EVENTS.cycleCreated,
      summary: `${cycleLabel(cycle)} created`,
      dedupeKey: `cycle:${cycle.id}:created`,
    }),
  );

const FIELDS = [
  ['description', 'description'],
  ['startDate', 'start date'],
  ['endDate', 'end date'],
] as const satisfies TrackedFields<Cycle>;

export const publishCycleChanges = (tx: Tx, actor: TimelineActor, cycle: Cycle, before: Cycle) =>
  publishEvents(
    tx,
    fieldChanges(
      EVENTS.cycleChanged,
      { ...before, name: cycleLabel(before) },
      { ...cycle, name: cycleLabel(cycle) },
      FIELDS,
    ).map((event) => aboutCycle(actor, cycle, event)),
  );

/** Ended, by a member early or by the cycle job on its day; its open tasks moved on. */
export const publishCycleEnded = (
  tx: Tx,
  actor: TimelineActor,
  cycle: Cycle,
  next: Pick<Cycle, 'id' | 'name' | 'number'>,
  unfinishedTaskIds: string[],
) =>
  publishEvent(
    tx,
    aboutCycle(actor, cycle, {
      type: EVENTS.cycleEnded,
      payload: { nextCycleId: next.id, unfinishedTaskIds },
      summary: unfinishedTaskIds.length
        ? `${cycleLabel(cycle)} ended; ${unfinishedTaskIds.length} open tasks moved to ${cycleLabel(next)}`
        : `${cycleLabel(cycle)} ended`,
      dedupeKey: `cycle:${cycle.id}:ended`,
    }),
  );
