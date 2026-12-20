import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { AUDIT, PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal, recordAudit } from '#/db/core-functions.ts';
import { STATUS_TYPES, tasks } from '#/db/schema.ts';
import { notFound, reads, refused, writes } from '#/orpc.ts';
import { CountedPage, DateInput, Id, PageInput } from '#/modules/shared.ts';
import { firstStatusOf, getStatus } from '#/modules/statuses/statuses.ts';
import { getTeam, teamMemberIds } from '#/modules/teams/service.ts';
import { listTasks } from './list.ts';
import { relateTasks } from './relations.ts';
import { Task } from './schemas.ts';
import { type Actor, createTask, TaskFields, updateTask } from './service.ts';
import { subscribe } from './subscribers.ts';
import { TaskFilter } from './tasks.ts';
import { publishAccepted, publishDeclined, publishRequested } from './triageEvents.ts';

// Triage the Linear way: a request is a task waiting in its team's Triage status, numbered with
// the team's tasks. Accepting moves it on with its number; declining cancels it with a reason;
// a duplicate is cancelled as one; snoozing hides it from the inbox until a time.

/** A request to a team taking triage; without a member (`actor.userId`) it came from GitHub. */
export const requestTask = async (tx: Tx, actor: Actor, input: z.infer<typeof NewRequest>) => {
  const team = await getTeam(tx, input.teamId);
  const triage = await firstStatusOf(tx, team.id, STATUS_TYPES.triage);

  if (!team.triageEnabled || !triage) throw refused("The team doesn't take triage requests");

  const task = await createTask(tx, actor, { ...input, statusId: triage.id });
  const userIds = (await teamMemberIds(tx, team.id)).filter((id) => id !== actor.userId);

  await publishRequested(tx, actor, task, team.name, userIds);

  return task;
};

/** The request, locked: of two decisions at once, the second finds it decided. */
const waiting = async (tx: Tx, id: string) => {
  const [task] = await tx.select().from(tasks).where(eq(tasks.id, id)).for('update');

  if (!task) throw notFound('task');

  if (task.statusType !== STATUS_TYPES.triage) throw refused("The task isn't waiting in triage");

  return task;
};

const NewRequest = TaskFields.pick({
  description: true,
  priority: true,
  tagIds: true,
  customerId: true,
  companyId: true,
})
  .partial()
  .extend({ teamId: Id, name: TaskFields.shape.name });

const Inbox = TaskFilter.pick({
  teamId: true,
  customerIds: true,
  companyIds: true,
  filter: true,
  search: true,
})
  .extend(PageInput.shape)
  .extend({ snoozed: z.boolean().default(false) });

const triage = reads(PERMISSIONS.triageView)
  .route({
    summary:
      'List the requests waiting in triage, newest first, with a total count; filter by team, contact, filter or search; snoozed ones only with snoozed',
  })
  .input(Inbox)
  .output(CountedPage(Task))
  .handler(({ input: { snoozed, ...input }, context: { tx, member } }) =>
    listTasks(tx, member.userId, { ...input, sort: 'created' }, snoozed ? 'snoozed' : 'waiting'),
  );

const send = writes(PERMISSIONS.triageCreate)
  .route({
    summary:
      "Send a request to a team that takes triage: a task numbered next in its Triage status; notifies the team's other members",
  })
  .input(NewRequest)
  .output(Task)
  .handler(({ input, context: { tx, member } }) => requestTask(tx, member, input));

/** `statusId`, one of the team's statuses, or the team's first of `statusType`, else its backlog. */
const acceptedStatus = async (tx: Tx, teamId: string, input: AcceptInput) => {
  if (input.statusId) {
    const status = await getStatus(tx, input.statusId);

    if (status.teamId !== teamId) throw refused("The status isn't one of the team's");

    if (status.type === STATUS_TYPES.triage) throw refused('Accept it into a status past triage');

    return status;
  }

  const status = await firstStatusOf(tx, teamId, input.statusType ?? STATUS_TYPES.backlog);

  if (!status) throw refused('The team has no status of that type');

  return status;
};

const AcceptInput = z.object({
  id: Id,
  statusId: Id.optional(),
  statusType: z.number().int().min(1).max(5).optional(),
  reason: z.string().trim().max(200_000).optional(),
  /** Who takes it, and where it goes. */
  assigneeId: Id.nullable().optional(),
  projectId: Id.nullable().optional(),
  cycleId: Id.nullable().optional(),
});

type AcceptInput = z.infer<typeof AcceptInput>;

const accept = writes(PERMISSIONS.triageConvert)
  .route({
    summary:
      "Accept a request waiting in triage: it keeps its number and moves to statusId or the team's first status of statusType (backlog by default), optionally assigned and in a project or cycle",
  })
  .input(AcceptInput)
  .output(Task)
  .handler(
    async ({ input: { id, reason, statusId, statusType, ...placed }, context: { tx, member } }) => {
      const asked = await waiting(tx, id);
      const status = await acceptedStatus(tx, asked.teamId, { id, statusId, statusType });
      const task = await updateTask(tx, member, id, { ...placed, statusId: status.id });

      await publishAccepted(tx, member, task, reason);

      return task;
    },
  );

/** The request goes to the team's first cancelled status; `declineReason` says why. */
const decline = writes(PERMISSIONS.triageUpdate)
  .route({
    summary:
      'Decline a request waiting in triage with a reason: it is cancelled, not deleted, its requester hears why, and the decline is audited',
  })
  .input(z.object({ id: Id, reason: z.string().trim().min(1).max(2000) }))
  .output(Task)
  .handler(async ({ input, context: { tx, member } }) => {
    const asked = await waiting(tx, input.id);
    const cancelled = await firstStatusOf(tx, asked.teamId, STATUS_TYPES.cancelled);

    if (!cancelled) throw refused('The team has no cancelled status');

    await updateTask(tx, member, input.id, { statusId: cancelled.id });

    const [task] = await tx
      .update(tasks)
      .set({ declineReason: input.reason })
      .where(eq(tasks.id, input.id))
      .returning();

    if (!task) throw notFound('task');

    await publishDeclined(tx, member, task);
    await recordAudit(tx, member, AUDIT.triageDeclined, {
      type: 'task',
      id: task.id,
      label: task.name,
      changes: { declineReason: [null, input.reason] },
    });

    return task;
  });

/** Related as a duplicate, which cancels it; its requester follows the task it repeats. */
const markDuplicate = writes(PERMISSIONS.triageUpdate)
  .route({
    summary:
      'Decline a request waiting in triage as a duplicate of a task: it is cancelled and related to it, and its requester follows that task and hears of it',
  })
  .input(z.object({ id: Id, taskId: Id }))
  .output(Task)
  .handler(async ({ input, context: { tx, member } }) => {
    const asked = await waiting(tx, input.id);
    const [original] = await tx.select().from(tasks).where(eq(tasks.id, input.taskId));

    if (!original) throw notFound('task');

    await relateTasks(tx, member, asked, original, 'duplicate');
    await subscribe(tx, member.orgId, original.id, [asked.createdBy]);

    const [task] = await tx.select().from(tasks).where(eq(tasks.id, input.id));

    if (!task) throw notFound('task');

    await publishDeclined(tx, member, task, original);
    await recordAudit(tx, member, AUDIT.triageDeclined, {
      type: 'task',
      id: task.id,
      label: task.name,
      changes: { duplicateOfId: [null, original.id] },
    });

    return task;
  });

const snooze = writes(PERMISSIONS.triageUpdate)
  .route({
    summary:
      'Snooze a request waiting in triage until a time: it leaves the inbox and comes back then; null wakes it now',
  })
  .input(z.object({ id: Id, until: DateInput.nullable() }))
  .output(Task)
  .handler(async ({ input, context: { tx, member } }) => {
    await waiting(tx, input.id);

    if (input.until && input.until.getTime() <= Date.now()) {
      throw refused('Snooze until a time still to come');
    }

    const [task] = await tx
      .update(tasks)
      .set({ snoozedUntil: input.until })
      .where(and(eq(tasks.id, input.id), eq(tasks.statusType, STATUS_TYPES.triage)))
      .returning();

    if (!task) throw notFound('task');

    await liveSignal(tx, member.orgId, 'tasks', `task.${task.id}`);

    return task;
  });

export const triageProcedures = { triage, request: send, accept, decline, markDuplicate, snooze };
