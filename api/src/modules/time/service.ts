import { and, eq, isNull, sql } from 'drizzle-orm';
import { EVENTS } from '#/events.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal, publishEvent } from '#/db/core-functions.ts';
import { timeEntries } from '#/db/time.ts';
import { notFound, refused } from '#/orpc.ts';
import { aboutTask } from '#/modules/tasks/events.ts';
import { getTask } from '#/modules/tasks/queries.ts';
import type { TimelineActor } from '#/modules/timeline.ts';

type Entry = typeof timeEntries.$inferSelect;

/** "1h 30m", "45m", "20s": how long, as a timeline says it. */
const spoken = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (hours === 0 && minutes === 0) return `${seconds}s`;

  return [hours > 0 ? `${hours}h` : '', minutes > 0 ? `${minutes}m` : ''].filter(Boolean).join(' ');
};

/** A task time can be logged on: one that is not archived. */
export const workableTask = async (tx: Tx, taskId: string) => {
  const task = await getTask(tx, taskId);

  if (task.archivedAt) throw refused('Restore the task before logging time on it');

  return task;
};

export const getEntry = async (tx: Tx, id: string) => {
  const [entry] = await tx.select().from(timeEntries).where(eq(timeEntries.id, id));

  if (!entry) throw notFound('time entry');

  return entry;
};

/** The task's and the member's views follow a change to their time. */
export const signalTime = async (tx: Tx, orgId: string, entry: Entry) => {
  await liveSignal(tx, orgId, `task.${entry.taskId}`);
  await liveSignal(tx, orgId, `time.${entry.memberId}`);
};

/** "Logged 1h 30m" on the task's timeline, once the entry has its length. */
export const publishLogged = async (tx: Tx, actor: TimelineActor, entry: Entry) => {
  if (entry.seconds === null) return;

  const task = await getTask(tx, entry.taskId);

  await publishEvent(
    tx,
    aboutTask(actor, task, {
      type: EVENTS.timeLogged,
      summary: `Logged ${spoken(entry.seconds)} on ${task.name}`,
      payload: {
        entryId: entry.id,
        memberId: entry.memberId,
        seconds: entry.seconds,
        startedAt: entry.startedAt,
      },
      dedupeKey: `time:${entry.id}:logged`,
    }),
  );
};

/** Stops the member's running timer, if one runs: its length is the time since it started. */
export const stopRunning = async (tx: Tx, actor: TimelineActor, memberId: string) => {
  const [stopped] = await tx
    .update(timeEntries)
    .set({
      seconds: sql`greatest(1, round(extract(epoch from (now() - ${timeEntries.startedAt}))))::int`,
    })
    .where(and(eq(timeEntries.memberId, memberId), isNull(timeEntries.seconds)))
    .returning();

  if (!stopped) return null;

  await publishLogged(tx, actor, stopped);
  await signalTime(tx, actor.orgId, stopped);

  return stopped;
};
