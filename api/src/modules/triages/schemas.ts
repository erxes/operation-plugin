import { createSelectSchema } from 'drizzle-zod';
import { triages } from '#/db/schema.ts';

export const Triage = createSelectSchema(triages).omit({ orgId: true });
