import { eq, lte, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { FREQUENCIES, taskRecurrences } from '#/db/taskLinks.ts';
import { inOrder } from '#/lib/sequence.ts';
import { logger } from '#/logger.ts';
import { reads, refused, writes } from '#/orpc.ts';
import { Id, Removed } from '#/modules/shared.ts';
import { getTask } from './queries.ts';
import { addDays, nextDay } from './repeatDays.ts';
import { createTask } from './service.ts';

// A repeating task makes a copy of itself on each day it falls on, as Linear's recurring issues
// do: the task itself is the first, the copies follow on schedule. A copy is the task as it
// stands that day, in its team's first to-do status.

const Recurrence = createSelectSchema(taskRecurrences, {
  weekdays: z.array(z.number()),
}).omit({ orgId: true });

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A day is YYYY-MM-DD');

const RepeatInput = z.object({
  id: Id,
  frequency: z.enum(FREQUENCIES),
  interval: z.number().int().min(1).max(365),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7),
  startOn: Day,
  dueAfterDays: z.number().int().min(0).max(365).nullable(),
});

const shown = ({ orgId: _org, ...recurrence }: typeof taskRecurrences.$inferSelect) => recurrence;

/** The organisation's day: `withOrg` set its time zone. */
const todayOf = async (tx: Tx, now = new Date()) => {
  const [row] = await tx
    .execute<{ day: string }>(
      sql`select to_char((${now.toISOString()}::timestamptz)::date, 'YYYY-MM-DD') as day`,
    )
    .then((result) => result.rows);

  if (!row) throw new Error('No day');

  return row.day;
};

const recurrenceOf = async (tx: Tx, taskId: string) => {
  const [row] = await tx.select().from(taskRecurrences).where(eq(taskRecurrences.taskId, taskId));

  return row ? shown(row) : null;
};

const recurrence = reads(PERMISSIONS.taskView)
  .route({ summary: 'How a task repeats, and the day its next copy is made; null if it does not' })
  .input(z.object({ id: Id }))
  .output(Recurrence.nullable())
  .handler(async ({ input, context: { tx } }) => {
    await getTask(tx, input.id);

    return recurrenceOf(tx, input.id);
  });

const repeat = writes(PERMISSIONS.taskUpdate)
  .route({
    summary:
      'Make a task repeat daily, weekly on given days or monthly: a copy is made on each day it falls on',
  })
  .input(RepeatInput)
  .output(Recurrence)
  .handler(async ({ input: { id, ...schedule }, context: { tx, member } }) => {
    const task = await getTask(tx, id);

    if (task.parentId) throw refused('A sub-task repeats with its parent: make the parent repeat');

    if (schedule.frequency !== 'weekly') schedule.weekdays = [];

    const today = await todayOf(tx);

    // The task itself stands for its start day (or today, once that has passed), so the first
    // copy comes after it, even when the browser's day runs ahead of the organisation's.
    const nextOn = nextDay(
      schedule,
      addDays(schedule.startOn > today ? schedule.startOn : today, 1),
    );

    const values = { ...schedule, nextOn };

    const [row] = await tx
      .insert(taskRecurrences)
      .values({ ...values, orgId: member.orgId, taskId: id, createdBy: member.userId })
      .onConflictDoUpdate({ target: taskRecurrences.taskId, set: values })
      .returning();

    if (!row) throw new Error('The task does not repeat');

    await liveSignal(tx, member.orgId, `task.${id}`);

    return shown(row);
  });

const stopRepeating = writes(PERMISSIONS.taskUpdate)
  .route({ summary: 'Stop a task repeating; the copies made stay' })
  .input(z.object({ id: Id }))
  .output(Removed)
  .handler(async ({ input, context: { tx, member } }) => {
    await getTask(tx, input.id);
    await tx.delete(taskRecurrences).where(eq(taskRecurrences.taskId, input.id));
    await liveSignal(tx, member.orgId, `task.${input.id}`);

    return { id: input.id };
  });

type Row = typeof taskRecurrences.$inferSelect;

/** The task's fields a copy takes; without its place in projects, should those refuse it. */
const copyOf = async (tx: Tx, row: Row, today: string) => {
  const task = await getTask(tx, row.taskId);

  const [due] =
    row.dueAfterDays === null
      ? [undefined]
      : await tx
          .execute<{ at: Date }>(
            sql`select (${addDays(today, row.dueAfterDays)}::date)::timestamptz as at`,
          )
          .then((result) => result.rows);

  const base = {
    teamId: task.teamId,
    name: task.name,
    description: task.description,
    priority: task.priority,
    assigneeId: task.assigneeId,
    tagIds: task.tagIds,
    customerId: task.customerId,
    companyId: task.companyId,
    estimatePoint: task.estimatePoint,
    targetDate: due ? new Date(due.at) : null,
  };

  return {
    full: {
      ...base,
      projectId: task.projectId,
      milestoneId: task.milestoneId,
      propertiesData: task.propertiesData,
    },
    base,
  };
};

/** One copy, in a savepoint: a project that no longer takes the team leaves the copy out of it. */
const makeCopy = async (tx: Tx, row: Row, today: string) => {
  const actor = { orgId: row.orgId, userId: row.createdBy ?? undefined };
  const { full, base } = await copyOf(tx, row, today);

  try {
    return await tx.transaction((inner) => createTask(inner, actor, full));
  } catch (error) {
    logger.warn({ err: error, recurrenceId: row.id }, 'repeat copied without its project');

    return tx.transaction((inner) => createTask(inner, actor, base));
  }
};

/**
 * Makes the copies due today or before in one organisation, one per repeating task however many
 * days were missed, and moves each to its next day. Rows are locked, so two runs never copy the
 * same day twice.
 */
export const makeRepeats = async (orgId: string, now = new Date()) =>
  withOrg(orgId, async (tx) => {
    const today = await todayOf(tx, now);

    const due = await tx
      .select()
      .from(taskRecurrences)
      .where(lte(taskRecurrences.nextOn, today))
      .for('update', { skipLocked: true });

    // One after another: each copy takes its team's next number in savepoints of this one
    // transaction.
    await inOrder(due, async (row) => {
      const copy = await makeCopy(tx, row, today).catch((error: unknown) => {
        logger.error({ err: error, recurrenceId: row.id }, 'repeat not copied');

        return null;
      });

      await tx
        .update(taskRecurrences)
        .set({ nextOn: nextDay(row, addDays(today, 1)), lastTaskId: copy?.id ?? row.lastTaskId })
        .where(eq(taskRecurrences.id, row.id));
    });

    return due.length;
  });

export const repeatProcedures = { recurrence, repeat, stopRepeating };
