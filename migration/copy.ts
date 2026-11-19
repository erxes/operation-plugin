import type { Document, FindCursor } from 'mongodb';
import type { z } from 'zod';
import type { Converted } from './convert.ts';
import type { Report } from './report.ts';
import { idOf, unreadable } from './source.ts';
import { BATCH, type Writer } from './writer.ts';

// The loop every step shares: skip documents already copied, convert a batch, insert it, and
// report each document's fate under the collection it came from.

export interface CopySpec<D extends { id: string }, R> {
  target: string;
  /** Read documents, from `read` or a union of collections (`readUnion`). */
  docs: AsyncIterable<D> | Iterable<D>;
  /** The source collection of a document, as the report names it. */
  sourceOf: (doc: D) => string;
  /** The key of the row a document becomes, when it is known before converting (its id). */
  keyOfDoc?: (doc: D) => string;
  keyOfRow: (row: R) => string;
  exists: (key: string) => boolean;
  /** Looks up the batch's ids in `id_map` before it is converted. */
  prime?: (docs: D[]) => Promise<void>;
  convert: (doc: D) => Converted<R>;
  /** Inserts rows, skipping clashes, and returns the keys of those it added. */
  insert: (rows: R[]) => Promise<string[]>;
  /** Records a copied row in the target index. */
  copied: (row: R) => void;
}

/** Documents of one collection read with `reader`; each is counted, unreadable ones reported. */
export async function* read<D>(
  cursor: FindCursor<Document>,
  reader: z.ZodType<D>,
  source: string,
  target: string,
  report: Report,
) {
  report.source(source, target);

  for await (const raw of cursor) {
    report.seen(source, target);

    const parsed = reader.safeParse(raw);

    if (parsed.success) yield parsed.data;
    else report.skip(source, idOf(raw), unreadable(parsed.error));
  }
}

/** Copies documents into one table; returns the keys of the rows it copied. */
export const copy = async <D extends { id: string }, R>(
  spec: CopySpec<D, R>,
  writer: Writer,
  report: Report,
) => {
  const copiedKeys = new Set<string>();

  const flush = async (docs: D[]) => {
    await spec.prime?.(docs);

    const rows = new Map<string, { row: R; doc: D }>();

    for (const doc of docs) {
      const source = spec.sourceOf(doc);
      const converted = spec.convert(doc);

      if ('skip' in converted) {
        report.skip(source, doc.id, converted.skip);
        continue;
      }

      const key = spec.keyOfRow(converted.row);

      if (spec.exists(key)) {
        report.existing(source, 1);
        continue;
      }

      if (rows.has(key)) {
        report.skip(source, doc.id, 'becomes the same row as another document');
        continue;
      }

      for (const field of converted.dropped) report.drop(source, doc.id, field);
      rows.set(key, { row: converted.row, doc });
    }

    const { copied, refused } = await writer.insert(
      [...rows.values()].map(({ row }) => row),
      spec.insert,
      spec.keyOfRow,
    );

    for (const [key, { row, doc }] of rows) {
      const source = spec.sourceOf(doc);

      if (copied.has(key)) {
        copiedKeys.add(key);
        spec.copied(row);
        report.copied(source, 1);
      } else {
        report.skip(source, doc.id, refused.get(key) ?? 'clashes with a unique key');
      }
    }
  };

  let batch: D[] = [];

  for await (const doc of spec.docs) {
    if (spec.keyOfDoc && spec.exists(spec.keyOfDoc(doc))) {
      report.existing(spec.sourceOf(doc), 1);
      continue;
    }

    batch.push(doc);

    if (batch.length === BATCH) {
      await flush(batch);
      batch = [];
    }
  }

  if (batch.length > 0) await flush(batch);

  return copiedKeys;
};
