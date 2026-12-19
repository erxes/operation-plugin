import { getTableColumns } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { JsonObject, Progress } from '#/db/columns.ts';
import { PROJECT_STATUSES } from '#/db/projectStatus.ts';
import { projects } from '#/db/schema.ts';

const { orgId, ...columns } = getTableColumns(projects);

/** What project procedures select and return: every column but `orgId`. */
export const projectColumns = columns;

/** A project's status: backlog, planned, in progress, paused, completed or cancelled. */
export const ProjectStatus = z.literal(Object.values(PROJECT_STATUSES));

export const Project = createSelectSchema(projects, {
  propertiesData: JsonObject,
  status: ProjectStatus,
}).omit({ orgId: true });

export const ProjectProgress = z.object({
  total: Progress,
  byAssignee: z.array(Progress.extend({ assigneeId: z.string().nullable() })),
  byTeam: z.array(Progress.extend({ teamId: z.string() })),
});
