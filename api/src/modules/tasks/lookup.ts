import { getTableColumns, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { tasks } from '#/db/schema.ts';
import { reads } from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';
import { Task } from './schemas.ts';

const { orgId, ...columns } = getTableColumns(tasks);

/** Tasks by id, for rows that name tasks they don't hold, such as the inbox's. */
const byIds = reads(PERMISSIONS.taskView)
  .route({ summary: 'Get up to 100 tasks by id; ids of deleted tasks are left out' })
  .input(z.object({ ids: z.array(Id).min(1).max(100) }))
  .output(z.array(Task))
  .handler(({ input, context: { tx } }) =>
    tx.select(columns).from(tasks).where(inArray(tasks.id, input.ids)),
  );

export const lookupProcedures = { byIds };
