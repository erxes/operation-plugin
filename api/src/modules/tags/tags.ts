import { and, asc, eq, getTableColumns, ilike, inArray, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { uniqueViolation } from '#/db/client.ts';
import { projects, tasks, triages } from '#/db/schema.ts';
import { tags } from '#/db/org.ts';
import { inOrder } from '#/lib/sequence.ts';
import { found, conflict, notFound, reads, writes } from '#/orpc.ts';
import { contains, Id, Removed, changesOf } from '#/modules/shared.ts';

const Fields = z.object({
  name: z.string().trim().min(1).max(100),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

const { orgId, ...columns } = getTableColumns(tags);

const Tag = createSelectSchema(tags).omit({ orgId: true });

const isTaken = (error: unknown) => uniqueViolation(error) !== undefined;

/** A task, project or request takes only tags that exist. */
export const checkTags = async (tx: Tx, tagIds: string[] | undefined) => {
  if (!tagIds?.length) return;

  const rows = await tx.select({ id: tags.id }).from(tags).where(inArray(tags.id, tagIds));

  if (rows.length !== new Set(tagIds).size) throw notFound('tag');
};

const list = reads(PERMISSIONS.taskView)
  .route({ summary: "List the organisation's task tags by name, optionally matching a search" })
  .input(z.object({ search: z.string().trim().max(100).optional() }))
  .output(z.array(Tag))
  .handler(({ input, context: { tx } }) =>
    tx
      .select(columns)
      .from(tags)
      .where(and(input.search ? ilike(tags.name, contains(input.search)) : undefined))
      .orderBy(asc(sql`lower(${tags.name})`)),
  );

const create = writes(PERMISSIONS.tagManage)
  .route({ summary: 'Create a tag with a unique name and an optional #rrggbb color' })
  .input(Fields.partial({ color: true }))
  .output(Tag)
  .handler(async ({ input, context: { tx, member } }) => {
    const [tag] = await tx
      .insert(tags)
      .values({ ...input, orgId: member.orgId })
      .returning(columns)
      .catch((error: unknown) => {
        throw isTaken(error) ? conflict(`A tag named ${input.name} exists`) : error;
      });

    return found(tag, 'tag');
  });

const update = writes(PERMISSIONS.tagManage)
  .route({ summary: "Change a tag's name or #rrggbb color; names stay unique" })
  .input(Fields.partial().extend({ id: Id }))
  .output(Tag)
  .handler(async ({ input: { id, ...fields }, context: { tx } }) => {
    const [tag] = await tx
      .update(tags)
      .set(changesOf(fields))
      .where(eq(tags.id, id))
      .returning(columns)
      .catch((error: unknown) => {
        throw isTaken(error) ? conflict(`A tag named ${fields.name} exists`) : error;
      });

    if (!tag) throw notFound('tag');

    return tag;
  });

/** Taken off every task, triage request and project too. */
const remove = writes(PERMISSIONS.tagManage)
  .route({
    summary: 'Delete a tag for good and take it off every task, triage request and project',
  })
  .input(z.object({ id: Id }))
  .output(Removed)
  .handler(async ({ input, context: { tx } }) => {
    const [tag] = await tx.delete(tags).where(eq(tags.id, input.id)).returning({ id: tags.id });

    if (!tag) throw notFound('tag');

    await inOrder([tasks, triages, projects], (table) =>
      tx
        .update(table)
        .set({ tagIds: sql`array_remove(${table.tagIds}, ${input.id})` })
        .where(sql`${input.id} = any(${table.tagIds})`),
    );

    return { id: input.id };
  });

export const tagProcedures = { list, create, update, remove };
