import { z } from 'zod';
import type { Kind } from './convert.ts';
import type { Writer } from './writer.ts';

// `officenext_import.id_map`, which the core importer fills: an old user, customer, company or
// field that merged into an existing row on import maps to that row's id. Every other id stays
// as it was. Ids are looked up a batch at a time and kept.

/** The table as the core importer creates it; created here too when core hasn't run yet. */
export const ID_MAP_DDL = `
  create schema if not exists officenext_import;
  create table if not exists officenext_import.id_map(
    kind text, old_id text, new_id text, primary key(kind, old_id)
  )`;

const Mapped = z.object({ old_id: z.string(), new_id: z.string() });

export class IdMap {
  readonly #known = new Map<string, string>();
  readonly #asked = new Set<string>();
  readonly #writer: Writer;

  constructor(writer: Writer) {
    this.#writer = writer;
  }

  static #key(kind: Kind, id: string) {
    return `${kind}/${id}`;
  }

  /** Looks up the ids not asked about yet. */
  async prime(kind: Kind, ids: Iterable<string>) {
    const missing = [...new Set(ids)].filter((id) => !this.#asked.has(IdMap.#key(kind, id)));

    if (missing.length === 0) return;

    const { rows } = await this.#writer.query(
      'select old_id, new_id from officenext_import.id_map where kind = $1 and old_id = any($2)',
      [kind, missing],
    );

    for (const id of missing) this.#asked.add(IdMap.#key(kind, id));

    for (const row of z.array(Mapped).parse(rows)) {
      this.#known.set(IdMap.#key(kind, row.old_id), row.new_id);
    }
  }

  get(kind: Kind, id: string) {
    return this.#known.get(IdMap.#key(kind, id)) ?? id;
  }
}
