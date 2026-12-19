import { TIMELINES } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import type { Tx } from '#/db/client.ts';
import { publishEvent, publishEvents, subjectOf } from '#/db/core-functions.ts';
import type { triages } from '#/db/schema.ts';
import {
  about,
  fieldChanges,
  type RecordEvent,
  type TimelineActor,
  type TrackedFields,
} from '#/modules/timeline.ts';

// What happens to a triage request, on its timeline (`operation.triage`). Once accepted it is
// a task with the same id, and the task's timeline goes on from there.

type Triage = typeof triages.$inferSelect;

/** The team's triage page, with the request open. */
const triageLink = (triage: Pick<Triage, 'id' | 'teamId'>) =>
  `/operation/team/${triage.teamId}/triage/${triage.id}`;

const fieldsOf = ({ orgId: _org, description: _text, id, ...triage }: Triage) => ({
  triageId: id,
  ...triage,
});

const aboutTriage = (actor: TimelineActor, triage: Triage, event: RecordEvent) =>
  about(
    actor,
    {
      entityType: TIMELINES.triage,
      id: triage.id,
      link: triageLink(triage),
      fields: fieldsOf(triage),
    },
    event,
  );

/** Sent to `teamName`; its other members hear of it. */
export const publishTriageCreated = (
  tx: Tx,
  actor: TimelineActor,
  triage: Triage,
  teamName: string,
  userIds: string[],
) =>
  publishEvent(
    tx,
    aboutTriage(actor, triage, {
      type: EVENTS.triageCreated,
      summary: `Triage request ${triage.name} sent to ${teamName}`,
      dedupeKey: `triage:${triage.id}:created`,
      notify: {
        userIds,
        title: `New triage request in ${teamName}: ${triage.name}`,
        link: triageLink(triage),
      },
      ...subjectOf(triage),
    }),
  );

const FIELDS = [
  ['description', 'description'],
  ['priority', 'priority'],
  ['tagIds', 'tags'],
  ['customerId', 'customer'],
  ['companyId', 'company'],
] as const satisfies TrackedFields<Triage>;

export const publishTriageChanges = (
  tx: Tx,
  actor: TimelineActor,
  triage: Triage,
  before: Triage,
) =>
  publishEvents(
    tx,
    fieldChanges(EVENTS.triageChanged, before, triage, FIELDS).map((event) =>
      aboutTriage(actor, triage, event),
    ),
  );

/** Its requester hears why, unless they declined it themselves. */
export const publishDeclined = (tx: Tx, actor: TimelineActor, triage: Triage) =>
  publishEvent(
    tx,
    aboutTriage(actor, triage, {
      type: EVENTS.triageDeclined,
      payload: { reason: triage.declineReason, duplicateOfId: triage.duplicateOfId },
      summary: `Declined ${triage.name}`,
      notify:
        triage.createdBy && triage.createdBy !== actor.userId
          ? {
              userIds: [triage.createdBy],
              title: `Your request ${triage.name} was declined: ${triage.declineReason ?? ''}`,
              link: triageLink(triage),
            }
          : undefined,
    }),
  );
