import { and, asc, desc, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { z } from 'zod';

/** One sort key of a keyset page. Its values are never null. */
export type SortKey = {
  column: SQL | AnyColumn;
  desc?: boolean;
  cast?: 'timestamptz' | 'int';
};

export const orderOf = (keys: SortKey[]) =>
  keys.map((key) => (key.desc ? desc(key.column) : asc(key.column)));

/** Rows after the cursor's: `(k1 > v1) or (k1 = v1 and k2 > v2) or …`, each key in its own direction. */
export const afterCursor = (keys: SortKey[], values: unknown[] | null) => {
  if (!values || values.length !== keys.length) return undefined;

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

export const IdList = z.array(Id).max(500);

/** Dates arrive as ISO strings or Date objects; null clears the field. */
export const DateInput = z.coerce.date();

export const Priority = z.number().int().min(0).max(4);

export const escapeLike = (text: string) => text.replaceAll(/[\\%_]/g, '\\$&');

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
