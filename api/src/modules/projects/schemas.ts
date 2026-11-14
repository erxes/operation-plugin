import { getTableColumns } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { JsonObject, Progress } from '#/db/columns.ts';
import { projects } from '#/db/schema.ts';

const { orgId, ...columns } = getTableColumns(projects);

/** What project procedures select and return: every column but `orgId`. */
export const projectColumns = columns;

export const Project = createSelectSchema(projects, { propertiesData: JsonObject }).omit({
  orgId: true,
});

export const ProjectProgress = z.object({
  total: Progress,
  byAssignee: z.array(Progress.extend({ assigneeId: z.string().nullable() })),
  byTeam: z.array(Progress.extend({ teamId: z.string() })),
});
