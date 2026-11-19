import { DrizzleQueryError } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DatabaseError, type PoolClient } from 'pg';

// Writes on one connection. With --write each batch commits on its own; a dry run keeps
// everything in one transaction, with a savepoint per batch, and rolls it back at the end, so it
// runs every insert and check a real run would and changes nothing.

export const BATCH = 500;

/** Why Postgres refused a row: the constraint it broke, or its message. */
const refusal = (error: unknown) => {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;

  if (cause instanceof DatabaseError) {
    return cause.constraint ? `refused: ${cause.constraint}` : `refused: ${cause.message}`;
  }

  return `refused: ${error instanceof Error ? error.message : String(error)}`;
};

export class Writer {
  readonly db: NodePgDatabase;
  readonly #client: PoolClient;
  readonly #orgId: string;
  readonly #write: boolean;

  constructor(client: PoolClient, orgId: string, write: boolean) {
    this.#client = client;
    this.#orgId = orgId;
    this.#write = write;
    this.db = drizzle({ client, casing: 'snake_case' });
  }

  async #setOrg() {
    await this.#client.query("select set_config('app.org_id', $1, true)", [this.#orgId]);
  }

  /** A dry run's one transaction; a real run needs none. */
  async start() {
    if (this.#write) return;

    await this.#client.query('begin');
    await this.#setOrg();
  }

  /** Rolls a dry run back. */
  async finish() {
    if (!this.#write) await this.#client.query('rollback');
  }

  /** Runs `fn` as one unit: a committed transaction, or a savepoint in the dry run's. */
  async unit<T>(fn: () => Promise<T>): Promise<T> {
    const [begin, commit, undo] = this.#write
      ? ['begin', 'commit', 'rollback']
      : [
          'savepoint unit',
          'release savepoint unit',
          'rollback to savepoint unit; release savepoint unit',
        ];

    await this.#client.query(begin);

    if (this.#write) await this.#setOrg();

    try {
      const result = await fn();

      await this.#client.query(commit);

      return result;
    } catch (error) {
      await this.#client.query(undo);
      throw error;
    }
  }

  /**
   * Inserts `rows` a batch at a time; `insert` returns the keys of the rows it added, skipping
   * any that clash with a unique key. A batch Postgres refuses is retried a row at a time, so
   * only the refused rows are left out, each with its reason.
   */
  async insert<R>(rows: R[], insert: (batch: R[]) => Promise<string[]>, keyOf: (row: R) => string) {
    const copied = new Set<string>();
    const refused = new Map<string, string>();

    for (let start = 0; start < rows.length; start += BATCH) {
      const batch = rows.slice(start, start + BATCH);

      try {
        for (const key of await this.unit(() => insert(batch))) copied.add(key);
      } catch {
        for (const row of batch) {
          try {
            for (const key of await this.unit(() => insert([row]))) copied.add(key);
          } catch (error) {
            refused.set(keyOf(row), refusal(error));
          }
        }
      }
    }

    return { copied, refused };
  }

  /** A query outside any batch: in the dry run's transaction, or on its own. */
  query(text: string, values?: unknown[]) {
    return this.#client.query(text, values);
  }
}
