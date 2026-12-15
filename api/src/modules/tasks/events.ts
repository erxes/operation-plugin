import { inArray } from 'drizzle-orm';
import { EVENTS, TIMELINES } from '#/core.ts';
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
import { queueMove } from '#/modules/discord/moves.ts';
import { type DiscordHappening, queueDiscord } from '#/modules/discord/queue.ts';
import { completionEvents } from './completion.ts';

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

const aboutTask = (actor: TimelineActor, task: Task, event: RecordEvent) =>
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

/** Moved to another status, told with both statuses' names. */
const statusEvents = async (tx: Tx, task: Task, before: Task): Promise<RecordEvent[]> => {
  if (task.statusId === before.statusId) return [];

  const names = new Map(
    (
      await tx
        .select({ id: statuses.id, name: statuses.name })
        .from(statuses)
        .where(inArray(statuses.id, [before.statusId, task.statusId]))
    ).map((status) => [status.id, status.name]),
  );

  const moved = {
    type: EVENTS.taskStatusChanged,
    payload: { previousStatusId: before.statusId },
    summary: `${task.name} moved from ${names.get(before.statusId) ?? 'a removed status'} to ${names.get(task.statusId) ?? 'a removed status'}`,
    dedupeKey: `task:${task.id}:status:${task.statusId}:${task.updatedAt.getTime()}`,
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
] as const satisfies TrackedFields<Task>;

/** A new task's assignee; `discord: false` (an import) leaves its team's Discord channels out. */
export const publishFirstAssignee = async (
  tx: Tx,
  actor: TimelineActor,
  task: Task,
  { discord }: { discord: boolean },
) => {
  await publishEvents(
    tx,
    assignmentEvents(actor, task, null).map((event) => aboutTask(actor, task, event)),
  );

  if (discord) await queueDiscord(tx, task, actor, discordAssignment(task, null));
};

/** The task's team channels on Discord hear of a new assignee. */
const discordAssignment = (task: Task, before: Task | null): DiscordHappening[] =>
  task.assigneeId && task.assigneeId !== (before?.assigneeId ?? null)
    ? [{ event: 'taskAssigned', assigneeId: task.assigneeId }]
    : [];

const isNewlyCompleted = (task: Task, before: Task) =>
  task.statusType === STATUS_TYPES.completed && before.statusType !== STATUS_TYPES.completed;

const CLOSED_TYPES = new Set<number>([STATUS_TYPES.completed, STATUS_TYPES.cancelled]);

/** Completed, cancelled, or open again after either: what the status change tells Discord. */
const discordStatus = (task: Task, before: Task): DiscordHappening[] => {
  if (task.statusType === before.statusType) return [];

  if (isNewlyCompleted(task, before)) return [{ event: 'taskCompleted' }];

  if (task.statusType === STATUS_TYPES.cancelled) return [{ event: 'taskCancelled' }];

  return CLOSED_TYPES.has(before.statusType) && !CLOSED_TYPES.has(task.statusType)
    ? [{ event: 'taskReopened' }]
    : [];
};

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
  const events = [
    ...fieldChanges(EVENTS.taskChanged, before, task, FIELDS),
    ...linkEvents(task, before),
    ...assignmentEvents(actor, task, before),
    ...(await statusEvents(tx, task, before)),
  ];

  await publishEvents(
    tx,
    events.map((event) => aboutTask(actor, task, event)),
  );

  if (task.teamId !== before.teamId) await queueMove(tx, task, before.teamId, actor);

  await queueDiscord(tx, task, actor, [
    ...discordAssignment(task, before),
    ...discordStatus(task, before),
  ]);

  if (isNewlyCompleted(task, before)) await completionEvents(tx, actor, task);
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
export const publishAccepted = async (
  tx: Tx,
  actor: TimelineActor,
  task: Task,
  reason?: string,
) => {
  const why =
    reason && reason.length > REASON_LENGTH ? `${reason.slice(0, REASON_LENGTH)}…` : reason;

  await publishEvent(
    tx,
    aboutTask(actor, task, {
      type: EVENTS.triageAccepted,
      payload: { reason: reason ?? null },
      summary: why ? `Accepted the request: ${why}` : 'Accepted the request',
    }),
  );
  await queueDiscord(tx, task, actor, [{ event: 'triageAccepted' }]);
};
