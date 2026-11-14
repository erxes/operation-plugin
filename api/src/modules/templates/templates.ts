import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { templates } from '#/db/schema.ts';
import { found, notFound, reads, writes } from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';
import { TaskFields } from '#/modules/tasks/service.ts';
import { getTeam } from '#/modules/teams/teams.ts';

/** What a template fills in on a new task. */
const Defaults = TaskFields.omit({ cycleId: true }).partial();

const getTemplate = async (tx: Tx, orgId: string, id: string) => {
  const [template] = await tx
    .select()
    .from(templates)
    .where(and(eq(templates.id, id), eq(templates.orgId, orgId)));

  if (!template) throw notFound('template');

  return template;
};

const list = reads()
  .input(z.object({ teamId: Id }))
  .handler(({ input, context: { tx, member } }) =>
    tx
      .select()
      .from(templates)
      .where(and(eq(templates.orgId, member.orgId), eq(templates.teamId, input.teamId)))
      .orderBy(desc(templates.createdAt)),
  );

const get = reads()
  .input(z.object({ id: Id }))
  .handler(({ input, context: { tx, member } }) => getTemplate(tx, member.orgId, input.id));

// Templates are part of making tasks, so the task permissions govern them, as before.
const create = writes(PERMISSIONS.taskCreate)
  .input(z.object({ teamId: Id, name: z.string().trim().min(1).max(200), defaults: Defaults }))
  .handler(async ({ input, context: { tx, member } }) => {
    await getTeam(tx, member.orgId, input.teamId);
    const [template] = await tx
      .insert(templates)
      .values({ ...input, orgId: member.orgId, createdBy: member.userId })
      .returning();

    return found(template, 'template');
  });

const update = writes(PERMISSIONS.taskUpdate)
  .input(
    z.object({
      id: Id,
      name: z.string().trim().min(1).max(200).optional(),
      defaults: Defaults.optional(),
    }),
  )
  .handler(async ({ input: { id, ...fields }, context: { tx, member } }) => {
    await getTemplate(tx, member.orgId, id);
    const [template] = await tx
      .update(templates)
      .set(fields)
      .where(eq(templates.id, id))
      .returning();

    return found(template, 'template');
  });

const remove = writes(PERMISSIONS.taskRemove)
  .input(z.object({ id: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    await getTemplate(tx, member.orgId, input.id);
    await tx.delete(templates).where(eq(templates.id, input.id));

    return { id: input.id };
  });

export const templateProcedures = { list, get, create, update, remove };
