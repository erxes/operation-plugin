import { and, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { EVENTS } from '#/events.ts';
import { withOrg } from '#/db/client.ts';
import { publishEvents } from '#/db/core-functions.ts';
import { orgDay } from '#/db/orgDay.ts';
import { STATUS_TYPES, tasks } from '#/db/schema.ts';
import { taskLink } from './events.ts';

// Due dates remind, as Linear's do: the assignee hears the day before a task is due, and the day
// after it was due if it is still open. Days are the organisation's, and reminders wait for its
// morning.

/** The organisation's hour from which a day's reminders go out. */
const MORNING = 8;

const OPEN = [STATUS_TYPES.backlog, STATUS_TYPES.unstarted, STATUS_TYPES.started];

/**
 * Tells each assignee of their open tasks due tomorrow and those that turned overdue today, from
 * the organisation's morning. The job runs hourly; the due day is in each dedupe key, so each
 * reminder goes once.
 */
export const remindDue = async (orgId: string, now = new Date()) =>
  withOrg(orgId, async (tx) => {
    // withOrg sets the organisation's time zone, so the hour is its own.
    const [clock] = await tx
      .execute<{ hour: number }>(
        sql`select extract(hour from ${now.toISOString()}::timestamptz)::int as hour`,
      )
      .then((result) => result.rows);

    if ((clock?.hour ?? 0) < MORNING) return 0;

    const today = orgDay(sql`${now.toISOString()}::timestamptz`);
    const due = orgDay(tasks.targetDate);
    const tomorrow = sql`${due} = ${today} + 1`;
    const yesterday = sql`${due} = ${today} - 1`;

    const found = await tx
      .select({
        id: tasks.id,
        name: tasks.name,
        teamId: tasks.teamId,
        number: tasks.number,
        assigneeId: tasks.assigneeId,
        targetDate: tasks.targetDate,
        day: sql<string>`to_char(${due}, 'YYYY-MM-DD')`,
        soon: sql<boolean>`${tomorrow}`,
      })
      .from(tasks)
      .where(
        and(
          isNotNull(tasks.assigneeId),
          isNull(tasks.archivedAt),
          inArray(tasks.statusType, OPEN),
          or(tomorrow, yesterday),
        ),
      );

    await publishEvents(
      tx,
      found.map((task) => {
        const kind = task.soon ? 'due-soon' : 'overdue';

        return {
          orgId,
          type: task.soon ? EVENTS.taskDueSoon : EVENTS.taskOverdue,
          payload: {
            taskId: task.id,
            name: task.name,
            teamId: task.teamId,
            number: task.number,
            assigneeId: task.assigneeId,
            targetDate: task.targetDate,
          },
          summary: task.soon ? `${task.name} is due tomorrow` : `${task.name} is overdue`,
          link: taskLink(task.id),
          dedupeKey: `task:${task.id}:${kind}:${task.day}`,
          notify: task.assigneeId
            ? {
                userIds: [task.assigneeId],
                title: task.soon ? `${task.name} is due tomorrow` : `${task.name} is overdue`,
                link: taskLink(task.id),
              }
            : undefined,
        };
      }),
    );

    return found.length;
  });
