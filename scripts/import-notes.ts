// Brings one organisation's old notes from the old erxes Mongo onto core's timelines, each on its
// task's, project's or triage request's Activity tab with its author and date. Run it after
// `pnpm migrate:import`, with the API's settings (core's address and the plugin's secret) and
// the `activities:write` scope approved:
//
//   MONGO_URL=mongodb://… ORG_ID=<core org id> DATA_URL=… CORE_URL=… PLUGIN_SECRET=… \
//     pnpm migrate:notes
//
// Nobody is notified. A repeated run skips the notes it brought over before (core keys each by
// the old note's id). A note whose author isn't a member of the organisation is listed, not
// brought.
import { MongoClient, ObjectId } from 'mongodb';
import { z } from 'zod';
import { core, TIMELINES } from '../api/src/core.ts';
import { noteContentType, noteText } from '../migration/import-transforms.ts';

const { MONGO_URL, ORG_ID } = process.env;

if (!MONGO_URL || !ORG_ID) {
  console.error('Set MONGO_URL and ORG_ID, and the API settings.');
  process.exit(1);
}

const Id = z.union([z.string(), z.instanceof(ObjectId).transform((id) => id.toHexString())]);

/** An old note: its Mongo `_id` as `id`, the record it's on, its blocks, author and date. */
const OldNote = z
  .object({
    _id: Id,
    contentId: Id,
    content: z.string(),
    createdBy: z.string(),
    createdAt: z.date(),
  })
  .transform(({ _id: id, ...note }) => ({ id, ...note }));

const api = core.forOrg(ORG_ID);
const mongo = await MongoClient.connect(MONGO_URL);
const failed: string[] = [];
let created = 0;
let seen = 0;

try {
  const source = mongo.db();

  for await (const document of source.collection('operation_notes').find({})) {
    const { _id: oldId } = document;
    seen += 1;

    try {
      const note = OldNote.parse(document);
      const { contentType } = await noteContentType(document, source);
      const body = noteText(note.content);

      if (!body) continue;

      const result = await api.activities.importNote({
        targetType: TIMELINES[contentType],
        targetId: note.contentId,
        body,
        authorId: note.createdBy,
        createdAt: note.createdAt.toISOString(),
        dedupeKey: `operation.note:${note.id}`,
      });

      if (result.created) created += 1;
    } catch (error) {
      failed.push(`${String(oldId)}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
} finally {
  await mongo.close();
}

console.info(`operation_notes → core timelines: ${created} new of ${seen}`);

if (failed.length > 0) {
  console.info(`Not brought:\n  ${failed.join('\n  ')}`);
  process.exitCode = 1;
}
