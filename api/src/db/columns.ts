import { randomUUID } from 'node:crypto';
import { integer, text, timestamp } from 'drizzle-orm/pg-core';
import { z } from 'zod';

// The column builders and JSON shapes the tables in schema.ts share.

export const id = () =>
  text()
    .primaryKey()
    .$defaultFn(() => randomUUID());

export const timestamps = {
  createdAt: timestamp({ withTimezone: true, precision: 3 }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true, precision: 3 })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const date = () => timestamp({ withTimezone: true, precision: 3 });

/** Priority 0 is none; 1 urgent, 2 high, 3 medium, 4 low. */
export const priority = () => integer().notNull().default(0);

/** Each priority's name, by its number. */
export const PRIORITY_LABELS = ['No priority', 'Urgent', 'High', 'Medium', 'Low'] as const;

export const Progress = z.object({
  totalScope: z.number(),
  totalStartedScope: z.number(),
  totalCompletedScope: z.number(),
});

export type Progress = z.infer<typeof Progress>;

export const ProgressChart = z.object({
  totalScope: z.number(),
  chartData: z.array(z.object({ date: z.string(), started: z.number(), completed: z.number() })),
});

export type ProgressChart = z.infer<typeof ProgressChart>;

/** A chart as the API answers it: `today` is the organisation's day, where the lines stop. */
export const DatedChart = ProgressChart.extend({ today: z.string() });

export const CycleStatistics = z.object({
  progress: Progress,
  progressByMember: z.array(Progress.extend({ assigneeId: z.string().nullable() })),
  progressByProject: z.array(Progress.extend({ projectId: z.string().nullable() })),
  chart: ProgressChart,
});

export type CycleStatistics = z.infer<typeof CycleStatistics>;

/** Free-form JSON: task and project properties, template defaults. */
export const JsonObject = z.record(z.string(), z.unknown());
