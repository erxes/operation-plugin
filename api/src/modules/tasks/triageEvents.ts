import { EVENTS } from '#/events.ts';
import type { Tx } from '#/db/client.ts';
import { publishEvent, subjectOf } from '#/db/core-functions.ts';
import type { tasks } from '#/db/schema.ts';
import type { TimelineActor } from '#/modules/timeline.ts';
import { aboutTask, taskLink } from './events.ts';

// A request's way through triage, on its task's timeline: sent to a team, then accepted or
// declined. Its requester hears how it went, unless they decided it themselves.

type Task = typeof tasks.$inferSelect;

/** Room the summary leaves for the reason, under core's 500 characters. */
const REASON_LENGTH = 400;

const short = (reason: string | null | undefined) =>
  reason && reason.length > REASON_LENGTH ? `${reason.slice(0, REASON_LENGTH)}…` : reason;

/** The requester, told by someone else. */
const requester = (actor: TimelineActor, task: Task) =>
  task.createdBy && task.createdBy !== actor.userId ? [task.createdBy] : [];

/** Sent to `teamName`; its other members (`userIds`) hear of it. */
export const publishRequested = (
  tx: Tx,
  actor: TimelineActor,
  task: Task,
  teamName: string,
  userIds: string[],
) =>
  publishEvent(
    tx,
    aboutTask(actor, task, {
      type: EVENTS.triageCreated,
      summary: `Request ${task.name} sent to ${teamName}`,
      dedupeKey: `triage:${task.id}:created`,
      notify: {
        userIds,
        title: `New triage request in ${teamName}: ${task.name}`,
        link: taskLink(task.id),
      },
      ...subjectOf(task),
    }),
  );

/** Who accepted it, and why. */
export const publishAccepted = (tx: Tx, actor: TimelineActor, task: Task, reason?: string) => {
  const why = short(reason);
  const userIds = requester(actor, task);

  return publishEvent(
    tx,
    aboutTask(actor, task, {
      type: EVENTS.triageAccepted,
      payload: { reason: reason ?? null },
      summary: why ? `Accepted the request: ${why}` : 'Accepted the request',
      notify: userIds.length
        ? { userIds, title: `Your request ${task.name} was accepted`, link: taskLink(task.id) }
        : undefined,
    }),
  );
};

/** Declined with a reason, or as a duplicate of `duplicateOf`. */
export const publishDeclined = (
  tx: Tx,
  actor: TimelineActor,
  task: Task,
  duplicateOf?: Pick<Task, 'id' | 'name'>,
) => {
  const why = duplicateOf ? `duplicate of ${duplicateOf.name}` : (short(task.declineReason) ?? '');
  const userIds = requester(actor, task);

  return publishEvent(
    tx,
    aboutTask(actor, task, {
      type: EVENTS.triageDeclined,
      payload: { reason: task.declineReason, duplicateOfId: duplicateOf?.id ?? null },
      summary: `Declined the request: ${why}`,
      notify: userIds.length
        ? {
            userIds,
            title: `Your request ${task.name} was declined: ${why}`,
            link: taskLink(duplicateOf?.id ?? task.id),
          }
        : undefined,
    }),
  );
};
