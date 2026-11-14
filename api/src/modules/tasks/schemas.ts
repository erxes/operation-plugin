import { createSelectSchema } from 'drizzle-zod';
import { JsonObject } from '#/db/columns.ts';
import { tasks } from '#/db/schema.ts';

/** A task as procedures answer with it. */
export const Task = createSelectSchema(tasks, { propertiesData: JsonObject }).omit({ orgId: true });
