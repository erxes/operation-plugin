import { sql } from 'drizzle-orm';
import { withOrg } from '#/db/client.ts';

// Core reads the plugin's views (the manifest's `relations` and `objects`) and refuses one whose
// columns don't hold what the manifest says, as Postgres type categories: N, D, S, B.
export const CATEGORY = {
  number: 'N',
  date: 'D',
  text: 'S',
  select: 'S',
  boolean: 'B',
  member: 'S',
} as const;

/** A view's columns, their type and its category, and whether core may read them. */
export const columnsOf = async (orgId: string, view: string) =>
  withOrg(orgId, async (tx) => {
    const { rows } = await tx.execute<{
      name: string;
      type: string;
      category: string;
      granted: boolean;
    }>(sql`
      select a.attname as name, t.typname as type, t.typcategory as category,
        has_table_privilege('erxes_core_reader', c.oid, 'SELECT') as granted
      from pg_class c
      join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
      join pg_type t on t.oid = a.atttypid
      where c.relname = ${view} and c.relkind = 'v'`);

    return rows;
  });

/** A view's rows as the organisation sees them. */
export const rowsOf = async (orgId: string, view: string) =>
  withOrg(orgId, async (tx) => {
    const { rows } = await tx.execute(sql`select * from ${sql.identifier(view)} order by 1, 2`);

    return rows;
  });
