import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { type AnyPgColumn, index, integer, text, timestamp } from 'drizzle-orm/pg-core';
import { z } from 'zod';

// The column and index builders and JSON shapes the tables in schema.ts share.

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

/**
 * A customer's or company's records, for their Tasks and Projects tabs and core's customer
 * filter (`relations.ts`). Most records have neither, so only those with one are indexed.
 */
export const contactIndexes = (
  name: string,
  t: { orgId: AnyPgColumn; customerId: AnyPgColumn; companyId: AnyPgColumn },
) => [
  index(`operation_${name}_customer_idx`)
    .on(t.orgId, t.customerId)
    .where(sql`${t.customerId} is not null`),
  index(`operation_${name}_company_idx`)
    .on(t.orgId, t.companyId)
    .where(sql`${t.companyId} is not null`),
];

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

export const CycleStatistics = z.object({
  progress: Progress,
  progressByMember: z.array(Progress.extend({ assigneeId: z.string().nullable() })),
  progressByProject: z.array(Progress.extend({ projectId: z.string().nullable() })),
  chart: ProgressChart,
});

export type CycleStatistics = z.infer<typeof CycleStatistics>;

/** Free-form JSON: task and project properties, template defaults. */
export const JsonObject = z.record(z.string(), z.unknown());
