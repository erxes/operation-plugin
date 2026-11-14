import { and, asc, eq, ilike, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { projects, tags, tasks, triages } from '#/db/schema.ts';
import { found, conflict, notFound, reads, writes } from '#/orpc.ts';
import { contains, Id } from '#/modules/shared.ts';

const Fields = z.object({
  name: z.string().trim().min(1).max(100),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

const isTaken = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'cause' in error
    ? isTaken(error.cause)
    : typeof error === 'object' && error !== null && 'code' in error && error.code === '23505';

const list = reads()
  .input(z.object({ search: z.string().trim().max(100).optional() }))
  .handler(({ input, context: { tx, member } }) =>
    tx
      .select()
      .from(tags)
      .where(
        and(
          eq(tags.orgId, member.orgId),
          input.search ? ilike(tags.name, contains(input.search)) : undefined,
        ),
      )
      .orderBy(asc(sql`lower(${tags.name})`)),
  );

const create = writes(PERMISSIONS.tagManage)
  .input(Fields.partial({ color: true }))
  .handler(async ({ input, context: { tx, member } }) => {
    const [tag] = await tx
      .insert(tags)
      .values({ ...input, orgId: member.orgId })
      .returning()
      .catch((error: unknown) => {
        throw isTaken(error) ? conflict(`A tag named ${input.name} exists`) : error;
      });

    return found(tag, 'tag');
  });

const update = writes(PERMISSIONS.tagManage)
  .input(Fields.partial().extend({ id: Id }))
  .handler(async ({ input: { id, ...fields }, context: { tx, member } }) => {
    const [tag] = await tx
      .update(tags)
      .set(fields)
      .where(and(eq(tags.id, id), eq(tags.orgId, member.orgId)))
      .returning()
      .catch((error: unknown) => {
        throw isTaken(error) ? conflict(`A tag named ${fields.name} exists`) : error;
      });

    if (!tag) throw notFound('tag');

    return tag;
  });

/** Taken off every task, triage request and project too. */
const remove = writes(PERMISSIONS.tagManage)
  .input(z.object({ id: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    const [tag] = await tx
      .delete(tags)
      .where(and(eq(tags.id, input.id), eq(tags.orgId, member.orgId)))
      .returning();

    if (!tag) throw notFound('tag');

    for (const table of [tasks, triages, projects]) {
      await tx
        .update(table)
        .set({ tagIds: sql`array_remove(${table.tagIds}, ${input.id})` })
        .where(and(eq(table.orgId, member.orgId), sql`${input.id} = any(${table.tagIds})`));
    }

    return { id: input.id };
  });

export const tagProcedures = { list, create, update, remove };
