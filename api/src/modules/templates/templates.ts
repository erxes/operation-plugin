import { desc, eq, getTableColumns } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { JsonObject } from '#/db/columns.ts';
import { templates } from '#/db/schema.ts';
import { found, notFound, reads, writes } from '#/orpc.ts';
import { Id, Removed, changesOf, checkDates } from '#/modules/shared.ts';
import { TaskFields } from '#/modules/tasks/service.ts';
import { getTeam } from '#/modules/teams/service.ts';

/** What a template fills in on a new task. */
const Defaults = TaskFields.omit({ cycleId: true }).partial();

const { orgId, ...columns } = getTableColumns(templates);

const Template = createSelectSchema(templates, { defaults: JsonObject }).omit({ orgId: true });

const getTemplate = async (tx: Tx, id: string) => {
  const [template] = await tx.select(columns).from(templates).where(eq(templates.id, id));

  if (!template) throw notFound('template');

  return template;
};

const list = reads(PERMISSIONS.taskView)
  .route({ summary: "List a team's task templates, newest first" })
  .input(z.object({ teamId: Id }))
  .output(z.array(Template))
  .handler(({ input, context: { tx } }) =>
    tx
      .select(columns)
      .from(templates)
      .where(eq(templates.teamId, input.teamId))
      .orderBy(desc(templates.createdAt)),
  );

const get = reads(PERMISSIONS.taskView)
  .route({ summary: 'Get one task template by id, with the defaults it fills in on a new task' })
  .input(z.object({ id: Id }))
  .output(Template)
  .handler(({ input, context: { tx } }) => getTemplate(tx, input.id));

// Templates are part of making tasks, so the task permissions govern them, as before.
const create = writes(PERMISSIONS.taskCreate)
  .route({
    summary:
      'Create a named task template for a team, with the task fields it fills in on a new task',
  })
  .input(z.object({ teamId: Id, name: z.string().trim().min(1).max(200), defaults: Defaults }))
  .output(Template)
  .handler(async ({ input, context: { tx, member } }) => {
    checkDates(input.defaults.startDate, input.defaults.targetDate);
    await getTeam(tx, input.teamId);

    const [template] = await tx
      .insert(templates)
      .values({ ...input, orgId: member.orgId, createdBy: member.userId })
      .returning(columns);

    return found(template, 'template');
  });

const update = writes(PERMISSIONS.taskUpdate)
  .route({ summary: 'Rename a task template or replace its defaults' })
  .input(
    z.object({
      id: Id,
      name: z.string().trim().min(1).max(200).optional(),
      defaults: Defaults.optional(),
    }),
  )
  .output(Template)
  .handler(async ({ input: { id, ...fields }, context: { tx } }) => {
    checkDates(fields.defaults?.startDate, fields.defaults?.targetDate);
    await getTemplate(tx, id);

    const [template] = await tx
      .update(templates)
      .set(changesOf(fields))
      .where(eq(templates.id, id))
      .returning(columns);

    return found(template, 'template');
  });

const remove = writes(PERMISSIONS.taskRemove)
  .route({ summary: 'Delete a task template for good' })
  .input(z.object({ id: Id }))
  .output(Removed)
  .handler(async ({ input, context: { tx } }) => {
    await getTemplate(tx, input.id);
    await tx.delete(templates).where(eq(templates.id, input.id));

    return { id: input.id };
  });

export const templateProcedures = { list, get, create, update, remove };
