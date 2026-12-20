import { and, eq, gte, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { orgDay } from '#/db/orgDay.ts';
import { tasks } from '#/db/schema.ts';
import { timeEntries } from '#/db/time.ts';
import { reads, refused } from '#/orpc.ts';
import { Id, IdList } from '#/modules/shared.ts';

// A timesheet: logged time summed per member, task and day, as Harvest's and Everhour's reports
// add it up. Days are the member's own when the browser names its time zone, else the
// organisation's; running timers count once they stop.

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A day is YYYY-MM-DD');

/** An IANA time zone Postgres and the browser both know, such as `Asia/Ulaanbaatar`. */
const TimeZone = z
  .string()
  .max(64)
  .regex(/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)*$/, 'Not a time zone')
  .refine((zone) => {
    try {
      return Boolean(new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone);
    } catch {
      return false;
    }
  }, 'Not a time zone');

/** The most rows one report answers: a year of a large team's days stays far below it. */
const MAX_ROWS = 20_000;

const ReportTask = z.object({
  id: z.string(),
  teamId: z.string(),
  number: z.number(),
  name: z.string(),
  projectId: z.string().nullable(),
  cycleId: z.string().nullable(),
  statusType: z.number(),
});

const report = reads(PERMISSIONS.taskView)
  .route({
    summary: 'Sum logged time per member, task and day, over days and the filters given',
  })
  .input(
    z
      .object({
        from: Day.optional(),
        to: Day.optional(),
        memberIds: IdList.optional(),
        teamId: Id.optional(),
        projectId: Id.optional(),
        cycleId: Id.optional(),
        taskId: Id.optional(),
        timeZone: TimeZone.optional(),
      })
      .refine(({ from, to }) => !from || !to || from <= to, 'The range ends before it starts'),
  )
  .output(
    z.object({
      rows: z.array(
        z.object({
          memberId: z.string(),
          taskId: z.string(),
          day: z.string(),
          seconds: z.number(),
        }),
      ),
      tasks: z.array(ReportTask),
      totalSeconds: z.number(),
    }),
  )
  .handler(async ({ input, context: { tx } }) => {
    const day = input.timeZone
      ? sql`(${timeEntries.startedAt} at time zone ${input.timeZone})::date`
      : orgDay(timeEntries.startedAt);

    const where = and(
      isNotNull(timeEntries.seconds),
      input.from ? gte(day, sql`${input.from}::date`) : undefined,
      input.to ? lte(day, sql`${input.to}::date`) : undefined,
      input.memberIds?.length ? inArray(timeEntries.memberId, input.memberIds) : undefined,
      input.teamId ? eq(tasks.teamId, input.teamId) : undefined,
      input.projectId ? eq(tasks.projectId, input.projectId) : undefined,
      input.cycleId ? eq(tasks.cycleId, input.cycleId) : undefined,
      input.taskId ? eq(timeEntries.taskId, input.taskId) : undefined,
    );

    const rows = await tx
      .select({
        memberId: timeEntries.memberId,
        taskId: timeEntries.taskId,
        day: sql<string>`to_char(${day}, 'YYYY-MM-DD')`,
        seconds: sql<number>`sum(${timeEntries.seconds})::int`,
      })
      .from(timeEntries)
      .innerJoin(tasks, eq(tasks.id, timeEntries.taskId))
      .where(where)
      // By position: the time zone is a parameter, so each mention of the day is its own
      // expression to Postgres.
      .groupBy(timeEntries.memberId, timeEntries.taskId, sql`3`)
      .orderBy(sql`3`, timeEntries.memberId, timeEntries.taskId)
      .limit(MAX_ROWS + 1);

    if (rows.length > MAX_ROWS) throw refused('Too much time to sum at once: pick fewer days');

    const taskIds = [...new Set(rows.map((row) => row.taskId))];

    const found =
      taskIds.length === 0
        ? []
        : await tx
            .select({
              id: tasks.id,
              teamId: tasks.teamId,
              number: tasks.number,
              name: tasks.name,
              projectId: tasks.projectId,
              cycleId: tasks.cycleId,
              statusType: tasks.statusType,
            })
            .from(tasks)
            .where(inArray(tasks.id, taskIds));

    return {
      rows,
      tasks: found,
      totalSeconds: rows.reduce((sum, row) => sum + row.seconds, 0),
    };
  });

export const timeReportProcedures = { report };
