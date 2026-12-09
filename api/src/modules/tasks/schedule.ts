import { and, asc, desc, getTableColumns, isNull, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { tasks } from '#/db/schema.ts';
import { countOf, DateInput } from '#/modules/shared.ts';
import { reads } from '#/orpc.ts';
import { Task } from './schemas.ts';
import { TaskFilter, taskConditions } from './tasks.ts';

const { orgId, ...columns } = getTableColumns(tasks);

/** The most tasks one window answers with; a wider window or a narrower filter shows the rest. */
const LIMIT = 500;

/** The longest window: a year and a month, the timeline's widest view with room to scroll. */
const MAX_DAYS = 400;

const DAY = 24 * 60 * 60 * 1000;

/** A task with only one date is a one-day bar on it. */
const starts = sql`coalesce(${tasks.startDate}, ${tasks.targetDate})`;
const ends = sql`coalesce(${tasks.targetDate}, ${tasks.startDate})`;

/**
 * The nearest task's day on one side of the window: where the latest task before it ends, or
 * where the earliest after it starts.
 */
const nearest = async (
  tx: Tx,
  where: SQL | undefined,
  window: { from: Date; to: Date },
  side: 'previous' | 'next',
) => {
  const edge = side === 'previous' ? ends : starts;

  const [row] = await tx
    .select({ day: sql`${edge}`.mapWith(tasks.targetDate) })
    .from(tasks)
    .where(
      and(
        where,
        side === 'previous' ? sql`${edge} < ${window.from}` : sql`${edge} >= ${window.to}`,
      ),
    )
    .orderBy(side === 'previous' ? desc(edge) : asc(edge))
    .limit(1);

  return row?.day ?? null;
};

/**
 * The timeline's tasks: those whose dates overlap `[from, to)`, earliest first, and how many
 * matching tasks have no dates at all.
 */
const schedule = reads(PERMISSIONS.taskView)
  .route({
    summary: `List tasks whose start or due date falls in a window of up to ${MAX_DAYS} days, earliest first, ${LIMIT} max; count the undated ones (capped at 10,000); for an empty window, give the nearest task's day on each side`,
  })
  .input(
    TaskFilter.extend({ from: DateInput, to: DateInput }).refine(
      ({ from, to }) => to > from && to.getTime() - from.getTime() <= MAX_DAYS * DAY,
      {
        message: `The window ends after it starts and spans at most ${MAX_DAYS} days`,
        path: ['to'],
      },
    ),
  )
  .output(
    z.object({
      items: z.array(Task),
      /** More tasks overlap the window than `items` holds. */
      capped: z.boolean(),
      unscheduledCount: z.number(),
      /** Counting the undated stopped at 10,000: there are more. */
      unscheduledCapped: z.boolean(),
      /** In an empty window: where the latest task before it ends. */
      previous: z.date().nullable(),
      /** In an empty window: where the earliest task after it starts. */
      next: z.date().nullable(),
    }),
  )
  .handler(async ({ input, context: { tx, member } }) => {
    const where = taskConditions(member.userId, input);

    const rows = await tx
      .select(columns)
      .from(tasks)
      .where(and(where, sql`${starts} < ${input.to}`, sql`${ends} >= ${input.from}`))
      .orderBy(asc(starts), asc(tasks.id))
      .limit(LIMIT + 1);

    const undated = await countOf(
      tx,
      tasks,
      and(where, isNull(tasks.startDate), isNull(tasks.targetDate)),
    );

    const empty = rows.length === 0;

    return {
      items: rows.slice(0, LIMIT),
      capped: rows.length > LIMIT,
      unscheduledCount: undated.totalCount,
      unscheduledCapped: undated.totalCapped,
      previous: empty ? await nearest(tx, where, input, 'previous') : null,
      next: empty ? await nearest(tx, where, input, 'next') : null,
    };
  });

export const taskScheduleProcedures = { schedule };
