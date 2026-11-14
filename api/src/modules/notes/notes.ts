import { and, asc, eq, getTableColumns, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { EVENTS, PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal, publishEvent } from '#/db/core-functions.ts';
import { activities, notes, projects, tasks, triages } from '#/db/schema.ts';
import { found, notFound, reads, refused, writes } from '#/orpc.ts';
import { recordActivity } from '#/modules/activities/activities.ts';
import { Id, IdList, Removed } from '#/modules/shared.ts';

type ContentType = (typeof notes.$inferSelect)['contentType'];

const ContentType = z.enum(['task', 'project', 'triage']);

const { orgId, ...columns } = getTableColumns(notes);

const Note = createSelectSchema(notes).omit({ orgId: true });

const Content = z.string().trim().min(1).max(200_000);

/** Where the note's record opens, for the mention notification. */
const linkOf = async (tx: Tx, contentType: ContentType, contentId: string) => {
  if (contentType === 'project') {
    const [project] = await tx
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(eq(projects.id, contentId));

    return project && { name: project.name, link: `/operation/projects/${project.id}` };
  }

  const table = contentType === 'task' ? tasks : triages;

  const [record] = await tx
    .select({ id: table.id, name: table.name, teamId: table.teamId })
    .from(table)
    .where(eq(table.id, contentId));

  const path = contentType === 'task' ? 'tasks' : 'triage';

  return (
    record && { name: record.name, link: `/operation/team/${record.teamId}/${path}/${record.id}` }
  );
};

export const createNote = async (
  tx: Tx,
  author: { orgId: string; userId: string },
  input: { contentType: ContentType; contentId: string; content: string; mentions?: string[] },
) => {
  const target = await linkOf(tx, input.contentType, input.contentId);

  if (!target) throw notFound(input.contentType);

  const mentions = [...new Set(input.mentions ?? [])];

  const [note] = await tx
    .insert(notes)
    .values({ ...input, mentions, orgId: author.orgId, createdBy: author.userId })
    .returning();

  if (!note) throw notFound('note');

  await recordActivity(tx, {
    orgId: author.orgId,
    contentId: input.contentId,
    module: 'NOTE',
    action: 'CREATED',
    newValue: note.id,
    createdBy: author.userId,
  });

  const userIds = mentions.filter((id) => id !== author.userId);

  if (userIds.length) {
    await publishEvent(tx, {
      orgId: author.orgId,
      type: EVENTS.noteMentioned,
      payload: { note, contentType: input.contentType, contentId: input.contentId },
      actorUserId: author.userId,
      entity: { type: `operation.${input.contentType}`, id: input.contentId },
      link: target.link,
      dedupeKey: `note:${note.id}:mentions`,
      notify: { userIds, title: `You were mentioned on ${target.name}`, link: target.link },
    });
  }

  await liveSignal(tx, author.orgId, `notes.${input.contentId}`);

  return note;
};

const getNote = async (tx: Tx, id: string) => {
  const [note] = await tx.select(columns).from(notes).where(eq(notes.id, id));

  if (!note) throw notFound('note');

  return note;
};

/** A record's notes, oldest first. */
const list = reads(PERMISSIONS.noteView)
  .input(z.object({ contentId: Id }))
  .output(z.array(Note))
  .handler(({ input, context: { tx } }) =>
    tx
      .select(columns)
      .from(notes)
      .where(eq(notes.contentId, input.contentId))
      .orderBy(asc(notes.createdAt), asc(notes.id)),
  );

const get = reads(PERMISSIONS.noteView)
  .input(z.object({ id: Id }))
  .output(Note)
  .handler(({ input, context: { tx } }) => getNote(tx, input.id));

const create = writes(PERMISSIONS.noteCreate)
  .input(
    z.object({
      contentType: ContentType,
      contentId: Id,
      content: Content,
      mentions: IdList.optional(),
    }),
  )
  .output(Note)
  .handler(({ input, context: { tx, member } }) => createNote(tx, member, input));

/** Authors change and delete only their own notes. */
const update = writes(PERMISSIONS.noteCreate)
  .input(z.object({ id: Id, content: Content, mentions: IdList.optional() }))
  .output(Note)
  .handler(async ({ input: { id, ...fields }, context: { tx, member } }) => {
    const before = await getNote(tx, id);

    if (before.createdBy !== member.userId) throw refused('Only its author can change a note');

    const [note] = await tx.update(notes).set(fields).where(eq(notes.id, id)).returning(columns);

    await liveSignal(tx, member.orgId, `notes.${before.contentId}`);

    return found(note, 'note');
  });

const remove = writes(PERMISSIONS.noteCreate)
  .input(z.object({ id: Id }))
  .output(Removed)
  .handler(async ({ input, context: { tx, member } }) => {
    const note = await getNote(tx, input.id);

    if (note.createdBy !== member.userId) throw refused('Only its author can delete a note');

    await tx.delete(notes).where(eq(notes.id, input.id));
    // Its line in the history goes with it.
    await tx
      .delete(activities)
      .where(
        and(
          eq(activities.contentId, note.contentId),
          eq(activities.module, 'NOTE'),
          sql`${activities.metadata}->>'newValue' = ${note.id}`,
        ),
      );
    await liveSignal(tx, member.orgId, `notes.${note.contentId}`);

    return { id: input.id };
  });

export const noteProcedures = { list, get, create, update, remove };
