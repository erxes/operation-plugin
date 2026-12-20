import { escapeLike } from '@erxes/plugin-sdk/filter';
import { and, asc, desc, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { refused } from '#/orpc.ts';

/** One sort key of a keyset page. Its values are never null. */
export type SortKey = {
  column: SQL | AnyColumn;
  desc?: boolean;
  cast?: 'timestamptz' | 'int';
};

export const orderOf = (keys: SortKey[]) =>
  keys.map((key) => (key.desc ? desc(key.column) : asc(key.column)));

const TIMESTAMP =
  /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}(?::?\d{2})?)$/;

/** A timestamp as JSON or Postgres writes it, on a day that exists, or ±infinity. */
const isTimestamp = (value: unknown) => {
  if (value === 'infinity' || value === '-infinity') return true;

  const parts = typeof value === 'string' ? TIMESTAMP.exec(value)?.slice(1).map(Number) : undefined;

  if (!parts) return false;

  const [year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0] = parts;
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    hour < 24 &&
    minute < 60 &&
    second < 60
  );
};

/** A whole number Postgres's `int` holds, as a number or as text. */
const isInt = (value: unknown) => {
  const number = typeof value === 'string' && /^-?\d{1,10}$/.test(value) ? Number(value) : value;

  return Number.isInteger(number) && Math.abs(Number(number)) <= 2_147_483_647;
};

/** A cursor's value for its key's cast; values are never null. */
const fits = (cast: SortKey['cast'], value: unknown) => {
  if (cast === 'timestamptz') return isTimestamp(value);

  if (cast === 'int') return isInt(value);

  return typeof value === 'string' || typeof value === 'number';
};

/** Rows after the cursor's: `(k1 > v1) or (k1 = v1 and k2 > v2) or …`, each key in its own direction. */
export const afterCursor = (keys: SortKey[], values: unknown[] | null) => {
  if (!values || values.length !== keys.length) return undefined;

  if (!keys.every((key, index) => fits(key.cast, values[index]))) {
    throw refused("The cursor doesn't fit this order");
  }

  const value = (index: number) => {
    const cast = keys[index]?.cast;

    return cast ? sql`${values[index]}::${sql.raw(cast)}` : sql`${values[index]}`;
  };

  return or(
    ...keys.map((key, index) =>
      and(
        ...keys
          .slice(0, index)
          .map((earlier, position) => sql`${earlier.column} = ${value(position)}`),
        key.desc ? sql`${key.column} < ${value(index)}` : sql`${key.column} > ${value(index)}`,
      ),
    ),
  );
};

export const Id = z.string().trim().min(1).max(64);

/** The fields an update sets. One that sets none is refused: SQL has no empty `set`. */
export const changesOf = <T extends Record<string, unknown>>(fields: T) => {
  if (Object.values(fields).every((value) => value === undefined)) {
    throw refused('Nothing to change');
  }

  return fields;
};

export const IdList = z.array(Id).max(500);

/** Ids a record lists once each. */
export const UniqueIds = z
  .array(Id)
  .min(1)
  .max(100)
  .refine((ids) => new Set(ids).size === ids.length, 'An id is listed twice');

/** A start must not come after the target date. */
export const checkDates = (
  startDate: Date | null | undefined,
  targetDate: Date | null | undefined,
) => {
  if (startDate && targetDate && startDate > targetDate) {
    throw refused('The start is after the target date');
  }
};

/** Dates arrive as ISO strings or Date objects; null clears the field. */
export const DateInput = z.coerce.date();

/** A calendar day, `YYYY-MM-DD`. */
export const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A day is YYYY-MM-DD');

/** An IANA time zone Postgres and the browser both know, such as `Asia/Ulaanbaatar`. */
export const TimeZone = z
  .string()
  .max(64)
  .regex(/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)*$/, 'Not a time zone')
  .refine((zone) => {
    try {
      return Boolean(new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone);
    } catch {
      return false;
    }
  }, 'Not a time zone');

export const Priority = z.number().int().min(0).max(4);

/** An ILIKE pattern matching `text` anywhere, its `%`, `_` and `\` taken literally. */
export const contains = (text: string) => `%${escapeLike(text)}%`;

export const PageInput = z.object({
  // A name sort's cursor carries the name (500 characters, multibyte, as base64 JSON).
  cursor: z.string().max(4000).optional(),
  limit: z.number().int().min(1).max(100).default(50),
});

/**
 * Keyset cursors: the sort values of the last row, opaque to the UI.
 * `encodeCursor([a, b])` → base64url JSON; `decodeCursor` refuses junk.
 */
export const encodeCursor = (values: unknown[]) =>
  Buffer.from(JSON.stringify(values)).toString('base64url');

const CursorValues = z.array(z.union([z.string(), z.number(), z.null()]));

export const decodeCursor = (cursor: string | undefined) => {
  if (!cursor) return null;

  try {
    const parsed = CursorValues.safeParse(JSON.parse(Buffer.from(cursor, 'base64url').toString()));

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};

/** A page of `item`s as `pageOf` returns it. */
export const Page = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: z.string().nullable() });

/** Counting stops here, as core's lists do: the UI shows "10,000+". */
const COUNT_CAP = 10_000;

/** A page with how many rows match, for the count in a list's filter bar. */
export const CountedPage = <T extends z.ZodType>(item: T) =>
  Page(item).extend({ totalCount: z.number(), totalCapped: z.boolean() });

/** How many rows of `table` match `where`, counting no further than the cap. */
export const countOf = async (tx: Tx, table: PgTable, where: SQL | undefined) => {
  const counted = tx
    .select({ one: sql`1` })
    .from(table)
    .where(where)
    .limit(COUNT_CAP + 1);

  const [count] = await tx
    .select({ total: sql<number>`count(*)::int` })
    .from(counted.as('counted'));

  const total = count?.total ?? 0;

  return { totalCount: Math.min(total, COUNT_CAP), totalCapped: total > COUNT_CAP };
};

/** What a delete answers. */
export const Removed = z.object({ id: z.string() });

/** One page from `limit + 1` rows: `nextCursor` comes from the last row shown. */
export const pageOf = <T>(rows: T[], limit: number, cursorOf: (row: T) => unknown[]) => {
  const items = rows.slice(0, limit);
  const last = items.at(-1);

  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(cursorOf(last)) : null,
  };
};
