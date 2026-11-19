import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// What the import did with each source collection: documents seen, rows copied, rows already
// there, and every document skipped or field dropped, with the reason and up to 5 example ids.

const EXAMPLES = 5;

interface Tally {
  count: number;
  examples: string[];
}

interface SourceReport {
  /** The table the rows go to, or `null` when the collection is left out. */
  target: string | null;
  seen: number;
  copied: number;
  /** Rows with this id that the table already holds (an earlier run). */
  existing: number;
  skipped: Map<string, Tally>;
  /** Values that had no place, on rows that were copied. */
  dropped: Map<string, Tally>;
  /** Why a collection is left out, or how its rows were folded into another table. */
  note?: string;
}

const tally = (map: Map<string, Tally>, reason: string, id: string) => {
  const entry = map.get(reason) ?? { count: 0, examples: [] };

  entry.count += 1;

  if (entry.examples.length < EXAMPLES) entry.examples.push(id);
  map.set(reason, entry);
};

const sum = (map: Map<string, Tally>) => [...map.values()].reduce((total, t) => total + t.count, 0);

export class Report {
  readonly #sources = new Map<string, SourceReport>();

  /** A source collection, created on first use. */
  source(name: string, target: string | null) {
    const found = this.#sources.get(name);

    if (found) return found;

    const created: SourceReport = {
      target,
      seen: 0,
      copied: 0,
      existing: 0,
      skipped: new Map(),
      dropped: new Map(),
    };

    this.#sources.set(name, created);

    return created;
  }

  seen(name: string, target: string | null) {
    this.source(name, target).seen += 1;
  }

  skip(name: string, id: string, reason: string) {
    tally(this.source(name, null).skipped, reason, id);
  }

  drop(name: string, id: string, field: string) {
    tally(this.source(name, null).dropped, field, id);
  }

  copied(name: string, count: number) {
    this.source(name, null).copied += count;
  }

  existing(name: string, count: number) {
    this.source(name, null).existing += count;
  }

  /** A collection with no rows to copy, or whose rows go elsewhere, and why. */
  note(name: string, target: string | null, note: string, seen = 0) {
    const source = this.source(name, target);

    source.note = note;
    source.seen += seen;
  }

  toJSON() {
    return Object.fromEntries(
      [...this.#sources.entries()].map(([name, s]) => [
        name,
        {
          target: s.target,
          seen: s.seen,
          copied: s.copied,
          existing: s.existing,
          skipped: sum(s.skipped),
          note: s.note,
          skipReasons: Object.fromEntries(s.skipped),
          droppedFields: Object.fromEntries(s.dropped),
        },
      ]),
    );
  }

  /** Writes `<dir>/Operation-plugin-<timestamp>.json` and returns its path. */
  save(dir: string, written: boolean) {
    mkdirSync(dir, { recursive: true });

    const stamp = new Date().toISOString().replaceAll(/[:.]/g, '-');
    const path = join(dir, `Operation-plugin-${written ? 'write' : 'dry-run'}-${stamp}.json`);

    writeFileSync(path, `${JSON.stringify({ written, sources: this.toJSON() }, null, 2)}\n`);

    return path;
  }

  print() {
    const rows = [...this.#sources.entries()].map(([name, s]) => ({
      source: name,
      target: s.target ?? '-',
      seen: s.seen,
      copied: s.copied,
      existing: s.existing,
      skipped: sum(s.skipped),
    }));

    console.table(rows);

    for (const [name, s] of this.#sources) {
      if (s.note) console.info(`${name}: ${s.note}`);

      for (const [reason, t] of s.skipped) {
        console.info(`  ${name} skipped ${t.count}: ${reason} (${t.examples.join(', ')})`);
      }

      for (const [field, t] of s.dropped) {
        console.info(`  ${name} dropped ${t.count}: ${field} (${t.examples.join(', ')})`);
      }
    }
  }
}
