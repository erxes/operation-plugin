import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { tasks, teams } from '#/db/schema.ts';
import { timeEntries } from '#/db/time.ts';
import { reads, refused, writes } from '#/orpc.ts';
import { DateInput, Id, Removed, changesOf } from '#/modules/shared.ts';
import { teamKey } from '#/modules/teams/service.ts';
import { getEntry, publishLogged, signalTime, stopRunning, workableTask } from './service.ts';

// A member's time on tasks: a timer they start and stop, or time they log by hand. Each member
// changes their own entries; `time.manage` changes anyone's.

export const TimeEntry = createSelectSchema(timeEntries).omit({ orgId: true });

/** An entry as the API answers it, without its organisation. */
const shown = ({ orgId: _org, ...entry }: typeof timeEntries.$inferSelect) => entry;

/** One entry: a minute to a day. A longer stretch is logged as one entry per day. */
const Seconds = z.number().int().min(60).max(86_400);

const Note = z.string().trim().max(2000).nullable();

/** A start no later than now: time is logged for work done, not planned. */
const Started = DateInput.refine(
  (date) => date.getTime() <= Date.now() + 60_000,
  'The start is in the future',
);

type Member = { userId: string; can: (action: string) => boolean };

/** An entry the member may change: their own, or anyone's with `time.manage`. */
const ownEntry = async (tx: Parameters<typeof getEntry>[0], id: string, member: Member) => {
  const entry = await getEntry(tx, id);

  if (entry.memberId !== member.userId && !member.can(PERMISSIONS.timeManage)) {
    throw refused("Only its member or a lead can change someone's time");
  }

  return entry;
};

const RunningTask = z.object({
  id: z.string(),
  teamId: z.string(),
  /** The team's key, for the task's reference: `ENG-12`. */
  teamKey: z.string(),
  number: z.number(),
  name: z.string(),
});

const entries = reads(PERMISSIONS.taskView)
  .route({ summary: "List the time logged on a task, latest first, with each member's total" })
  .input(z.object({ taskId: Id }))
  .output(
    z.object({
      items: z.array(TimeEntry),
      totalSeconds: z.number(),
      byMember: z.array(z.object({ memberId: z.string(), seconds: z.number() })),
    }),
  )
  .handler(async ({ input, context: { tx } }) => {
    const items = await tx
      .select()
      .from(timeEntries)
      .where(eq(timeEntries.taskId, input.taskId))
      .orderBy(desc(timeEntries.startedAt), desc(timeEntries.id))
      .limit(500);

    const totals = new Map<string, number>();

    for (const item of items) {
      totals.set(item.memberId, (totals.get(item.memberId) ?? 0) + (item.seconds ?? 0));
    }

    return {
      items: items.map(shown),
      totalSeconds: [...totals.values()].reduce((sum, seconds) => sum + seconds, 0),
      byMember: [...totals]
        .map(([memberId, seconds]) => ({ memberId, seconds }))
        .toSorted((a, b) => b.seconds - a.seconds),
    };
  });

const running = reads(PERMISSIONS.taskView)
  .route({ summary: "The signed-in member's running timer and its task, or null" })
  .output(z.object({ entry: TimeEntry, task: RunningTask }).nullable())
  .handler(async ({ context: { tx, member } }) => {
    const [row] = await tx
      .select({
        entry: timeEntries,
        task: { id: tasks.id, teamId: tasks.teamId, number: tasks.number, name: tasks.name },
        teamName: teams.name,
      })
      .from(timeEntries)
      .innerJoin(tasks, eq(tasks.id, timeEntries.taskId))
      .innerJoin(teams, eq(teams.id, tasks.teamId))
      .where(and(eq(timeEntries.memberId, member.userId), isNull(timeEntries.seconds)));

    return row
      ? { entry: shown(row.entry), task: { ...row.task, teamKey: teamKey(row.teamName) } }
      : null;
  });

const start = writes(PERMISSIONS.timeLog)
  .route({
    summary: "Start the signed-in member's timer on a task; a timer running elsewhere stops first",
  })
  .input(z.object({ taskId: Id }))
  .output(z.object({ entry: TimeEntry, stopped: TimeEntry.nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    await workableTask(tx, input.taskId);

    const stopped = await stopRunning(tx, member, member.userId);

    const [entry] = await tx
      .insert(timeEntries)
      .values({
        orgId: member.orgId,
        taskId: input.taskId,
        memberId: member.userId,
        startedAt: sql`now()`,
        createdBy: member.userId,
      })
      .returning();

    if (!entry) throw new Error('The timer did not start');

    await signalTime(tx, member.orgId, entry);

    return { entry: shown(entry), stopped: stopped ? shown(stopped) : null };
  });

const stop = writes(PERMISSIONS.timeLog)
  .route({ summary: "Stop the signed-in member's timer and log its time; null if none runs" })
  .output(TimeEntry.nullable())
  .handler(async ({ context: { tx, member } }) => {
    const stopped = await stopRunning(tx, member, member.userId);

    return stopped ? shown(stopped) : null;
  });

const log = writes(PERMISSIONS.timeLog)
  .route({
    summary: "Log time on a task by hand; for another member's work, it takes time.manage",
  })
  .input(
    z.object({
      taskId: Id,
      startedAt: Started,
      seconds: Seconds,
      note: Note.optional(),
      memberId: Id.optional(),
    }),
  )
  .output(TimeEntry)
  .handler(async ({ input, context: { tx, member } }) => {
    const memberId = input.memberId ?? member.userId;

    if (memberId !== member.userId && !member.can(PERMISSIONS.timeManage)) {
      throw refused("Only a lead can log someone else's time");
    }

    await workableTask(tx, input.taskId);

    const [entry] = await tx
      .insert(timeEntries)
      .values({
        orgId: member.orgId,
        taskId: input.taskId,
        memberId,
        startedAt: input.startedAt,
        seconds: input.seconds,
        note: input.note || null,
        createdBy: member.userId,
      })
      .returning();

    if (!entry) throw new Error('The time was not logged');

    await publishLogged(tx, member, entry);
    await signalTime(tx, member.orgId, entry);

    return shown(entry);
  });

const update = writes(PERMISSIONS.timeLog)
  .route({ summary: 'Change a time entry: when it started, how long, its note' })
  .input(
    z.object({
      id: Id,
      startedAt: Started.optional(),
      seconds: Seconds.optional(),
      note: Note.optional(),
    }),
  )
  .output(TimeEntry)
  .handler(async ({ input: { id, ...fields }, context: { tx, member } }) => {
    const entry = await ownEntry(tx, id, member);

    if (entry.seconds === null && fields.seconds !== undefined) {
      throw refused('Stop the timer before changing how long it ran');
    }

    const [changed] = await tx
      .update(timeEntries)
      .set(
        changesOf({
          startedAt: fields.startedAt,
          seconds: fields.seconds,
          note: fields.note === undefined ? undefined : fields.note || null,
        }),
      )
      .where(eq(timeEntries.id, id))
      .returning();

    if (!changed) throw new Error('The entry was not changed');

    await signalTime(tx, member.orgId, changed);

    return shown(changed);
  });

const remove = writes(PERMISSIONS.timeLog)
  .route({ summary: 'Delete a time entry, or discard a running timer' })
  .input(z.object({ id: Id }))
  .output(Removed)
  .handler(async ({ input, context: { tx, member } }) => {
    const entry = await ownEntry(tx, input.id, member);

    await tx.delete(timeEntries).where(eq(timeEntries.id, entry.id));
    await signalTime(tx, member.orgId, entry);

    return { id: entry.id };
  });

export const timeProcedures = { entries, running, start, stop, log, update, remove };
