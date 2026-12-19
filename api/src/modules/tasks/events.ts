import { inArray } from 'drizzle-orm';
import { TIMELINES } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import type { Tx } from '#/db/client.ts';
import { publishEvent, publishEvents, subjectOf } from '#/db/core-functions.ts';
import { STATUS_TYPES, statuses, type tasks } from '#/db/schema.ts';
import {
  about,
  fieldChanges,
  type RecordEvent,
  type TimelineActor,
  type TrackedFields,
} from '#/modules/timeline.ts';
import { completionEvents } from './completion.ts';
import { subscriberIds } from './subscribers.ts';

// What happens to a task, published in the transaction that changes it, on the task's
// timeline (`operation.task`). Created and linked also name its customer or company, so they
// show on theirs.

type Task = typeof tasks.$inferSelect;

/** The task's own page, where its timeline is. */
export const taskLink = (id: string) => `/operation/tasks/${id}`;

/** The task as an event carries it: its flat fields, without the text and custom values. */
const fieldsOf = ({
  orgId: _org,
  description: _text,
  propertiesData: _values,
  id,
  ...task
}: Task) => ({
  taskId: id,
  ...task,
});

/** `event` on the task's timeline. */
export const aboutTask = (actor: TimelineActor, task: Task, event: RecordEvent) =>
  about(
    actor,
    { entityType: TIMELINES.task, id: task.id, link: taskLink(task.id), fields: fieldsOf(task) },
    event,
  );

export const publishTaskCreated = (tx: Tx, actor: TimelineActor, task: Task) =>
  publishEvent(
    tx,
    aboutTask(actor, task, {
      type: EVENTS.taskCreated,
      summary: `Task ${task.name} created`,
      dedupeKey: `task:${task.id}:created`,
      ...subjectOf(task),
    }),
  );

/** Assigned or unassigned; a member assigned by someone else hears of it. */
const assignmentEvents = (actor: TimelineActor, task: Task, before: Task | null): RecordEvent[] => {
  const from = before?.assigneeId ?? null;
  const to = task.assigneeId;

  if (from === to) return [];

  if (!to) return [{ type: EVENTS.taskUnassigned, summary: `Unassigned ${task.name}` }];

  return [
    {
      type: EVENTS.taskAssigned,
      summary: `Assigned ${task.name}`,
      payload: { previousAssigneeId: from },
      dedupeKey: `task:${task.id}:assigned:${to}:${task.updatedAt.getTime()}`,
      // Assigning yourself sends no notification.
      notify:
        to === actor.userId
          ? undefined
          : { userIds: [to], title: `${task.name} is assigned to you`, link: taskLink(task.id) },
    },
  ];
};

/** Subscribers hear of it, except whoever made the change. */
const toSubscribers = (followers: string[], task: Task, title: string) =>
  followers.length ? { userIds: followers, title, link: taskLink(task.id) } : undefined;

/** Moved to another status, told with both statuses' names. */
const statusEvents = async (
  tx: Tx,
  task: Task,
  before: Task,
  followers: string[],
): Promise<RecordEvent[]> => {
  if (task.statusId === before.statusId) return [];

  const names = new Map(
    (
      await tx
        .select({ id: statuses.id, name: statuses.name })
        .from(statuses)
        .where(inArray(statuses.id, [before.statusId, task.statusId]))
    ).map((status) => [status.id, status.name]),
  );

  const summary = `${task.name} moved from ${names.get(before.statusId) ?? 'a removed status'} to ${names.get(task.statusId) ?? 'a removed status'}`;

  const moved = {
    type: EVENTS.taskStatusChanged,
    payload: { previousStatusId: before.statusId },
    summary,
    dedupeKey: `task:${task.id}:status:${task.statusId}:${task.updatedAt.getTime()}`,
    notify: toSubscribers(followers, task, summary),
  };

  if (task.statusType !== STATUS_TYPES.completed || before.statusType === STATUS_TYPES.completed) {
    return [moved];
  }

  return [
    moved,
    {
      type: EVENTS.taskCompleted,
      summary: `${task.name} completed`,
      dedupeKey: `task:${task.id}:completed:${task.updatedAt.getTime()}`,
    },
  ];
};

const CONTACTS = [
  ['customer', 'customerId'],
  ['company', 'companyId'],
] as const;

/** A customer or company newly on the task: it shows on their timeline too. */
const linkEvents = (task: Task, before: Task): RecordEvent[] =>
  CONTACTS.flatMap(([contactType, key]) => {
    const to = task[key];

    if (!to || to === before[key]) return [];

    return [
      {
        type: EVENTS.taskLinked,
        payload: { contactType, contactId: to },
        summary: `Linked a ${contactType} to ${task.name}`,
        subjectType: contactType,
        subjectId: to,
      },
    ];
  });

/** The fields told as "changed"; status, assignee and contacts have events of their own. */
const FIELDS = [
  ['description', 'description'],
  ['priority', 'priority'],
  ['teamId', 'team'],
  ['projectId', 'project'],
  ['milestoneId', 'milestone'],
  ['cycleId', 'cycle'],
  ['startDate', 'start date'],
  ['targetDate', 'due date'],
  ['estimatePoint', 'estimate'],
  ['tagIds', 'tags'],
  ['customerId', 'customer'],
  ['companyId', 'company'],
  ['propertiesData', 'properties'],
  ['parentId', 'parent task'],
] as const satisfies TrackedFields<Task>;

const PRIORITIES = ['no priority', 'urgent', 'high', 'medium', 'low'];

/** The changed events; a new priority reaches the subscribers. */
const changedEvents = (before: Task, task: Task, followers: string[]) =>
  fieldChanges(EVENTS.taskChanged, before, task, FIELDS).map((event) =>
    event.payload?.field === 'priority'
      ? {
          ...event,
          notify: toSubscribers(
            followers,
            task,
            `${task.name} is now ${PRIORITIES[task.priority] ?? 'no priority'}`,
          ),
        }
      : event,
  );

/** A new task's assignee. */
export const publishFirstAssignee = (tx: Tx, actor: TimelineActor, task: Task) =>
  publishEvents(
    tx,
    assignmentEvents(actor, task, null).map((event) => aboutTask(actor, task, event)),
  );

/**
 * What a change did to the task: its fields, contacts, assignee and status, and what a newly
 * completed task completed with it.
 */
export const publishTaskChanges = async (
  tx: Tx,
  actor: TimelineActor,
  task: Task,
  before: Task,
) => {
  const followers = (await subscriberIds(tx, task.id)).filter((id) => id !== actor.userId);

  const events = [
    ...changedEvents(before, task, followers),
    ...linkEvents(task, before),
    ...assignmentEvents(actor, task, before),
    ...(await statusEvents(tx, task, before, followers)),
  ];

  await publishEvents(
    tx,
    events.map((event) => aboutTask(actor, task, event)),
  );

  if (task.statusType === STATUS_TYPES.completed && before.statusType !== STATUS_TYPES.completed) {
    await completionEvents(tx, actor, task);
  }
};

/** On the task's timeline: the project it became. */
export const publishConverted = (
  tx: Tx,
  actor: TimelineActor,
  task: Task,
  project: { id: string; name: string },
) =>
  publishEvent(
    tx,
    aboutTask(actor, task, {
      type: EVENTS.taskConverted,
      payload: { projectId: project.id },
      summary: `${task.name} converted to the project ${project.name}`,
    }),
  );

/** Room the summary leaves for the reason, under core's 500 characters. */
const REASON_LENGTH = 400;

/** On the task a triage request became: who accepted it, and why. */
export const publishAccepted = (tx: Tx, actor: TimelineActor, task: Task, reason?: string) => {
  const why =
    reason && reason.length > REASON_LENGTH ? `${reason.slice(0, REASON_LENGTH)}…` : reason;

  return publishEvent(
    tx,
    aboutTask(actor, task, {
      type: EVENTS.triageAccepted,
      payload: { reason: reason ?? null },
      summary: why ? `Accepted the request: ${why}` : 'Accepted the request',
      // Its requester hears it is now a task, unless they accepted it themselves.
      notify:
        task.createdBy && task.createdBy !== actor.userId
          ? {
              userIds: [task.createdBy],
              title: `Your request ${task.name} was accepted`,
              link: taskLink(task.id),
            }
          : undefined,
    }),
  );
};
