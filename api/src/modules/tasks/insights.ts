import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { reads } from '#/orpc.ts';
import { Day, Id, IdList, TimeZone } from '#/modules/shared.ts';
import { insightsOf } from './insightsQueries.ts';
import { addDays } from './repeatDays.ts';

// Insights, as Linear's are: tasks created against tasks closed per week, the scope completed
// (velocity) and the lead time from created to completed, overall and per assignee. A week starts
// on Monday, in the browser's time zone when it names one, else the organisation's.

/** At most about two years of weeks, so a chart stays readable. */
const MAX_DAYS = 731;

const Week = z.object({
  week: z.string(),
  created: z.number(),
  completed: z.number(),
  cancelled: z.number(),
  completedScope: z.number(),
  leadDays: z.number().nullable(),
});

const insights = reads(PERMISSIONS.taskView)
  .route({
    summary: 'Count tasks created and closed per week, with velocity and lead time, by assignee',
  })
  .input(
    z
      .object({
        from: Day,
        to: Day,
        teamId: Id.optional(),
        projectId: Id.optional(),
        cycleId: Id.optional(),
        assigneeIds: IdList.optional(),
        timeZone: TimeZone.optional(),
      })
      .refine(({ from, to }) => from <= to, 'The range ends before it starts')
      .refine(({ from, to }) => addDays(from, MAX_DAYS) >= to, 'Pick at most two years at a time'),
  )
  .output(
    z.object({
      weeks: z.array(Week),
      totals: Week.omit({ week: true }),
      assignees: z.array(
        z.object({
          assigneeId: z.string().nullable(),
          completed: z.number(),
          completedScope: z.number(),
          leadDays: z.number().nullable(),
          open: z.number(),
        }),
      ),
    }),
  )
  .handler(({ input, context: { tx } }) => insightsOf(tx, input));

export const insightsProcedures = { insights };
