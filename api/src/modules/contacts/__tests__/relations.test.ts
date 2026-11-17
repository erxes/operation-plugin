import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { withOrg } from '#/db/client.ts';
import { projects, STATUS_TYPES, statuses, tasks, teams, triages } from '#/db/schema.ts';
import { RELATIONS } from '#/relations.ts';
import { newOrg } from '#/test/helpers.ts';

// Core's customer filter reads these views (the manifest's `relations`) and refuses one whose
// columns don't hold what the manifest says, as Postgres type categories: N, D, S, B.
const CATEGORY = {
  number: 'N',
  date: 'D',
  text: 'S',
  select: 'S',
  boolean: 'B',
  member: 'S',
} as const;

const columnsOf = async (orgId: string, view: string) =>
  withOrg(orgId, async (tx) => {
    const { rows } = await tx.execute<{ name: string; category: string; granted: boolean }>(sql`
      select a.attname as name, t.typcategory as category,
        has_table_privilege('erxes_core_reader', c.oid, 'SELECT') as granted
      from pg_class c
      join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
      join pg_type t on t.oid = a.atttypid
      where c.relname = ${view} and c.relkind = 'v'`);

    return rows;
  });

const rowsOf = async (orgId: string, view: string) =>
  withOrg(orgId, async (tx) => {
    const { rows } = await tx.execute(sql`select * from ${sql.identifier(view)} order by 1, 2`);

    return rows;
  });

const byText = (a: unknown, b: unknown) => String(a).localeCompare(String(b));

const TYPES = [
  STATUS_TYPES.started,
  STATUS_TYPES.unstarted,
  STATUS_TYPES.backlog,
  STATUS_TYPES.completed,
  STATUS_TYPES.cancelled,
];

/**
 * For Bat: a task, a project of every status type and priority, a waiting and a declined
 * request; a task with no customer.
 */
const seed = async (orgId: string) =>
  withOrg(orgId, async (tx) => {
    const [team] = await tx
      .insert(teams)
      .values({ orgId, name: 'Support' })
      .returning({ id: teams.id });

    const teamId = team?.id ?? '';

    const made = await tx
      .insert(statuses)
      .values(TYPES.map((type) => ({ orgId, teamId, name: `Status ${type}`, color: '#000', type })))
      .returning({ id: statuses.id, type: statuses.type });

    const [project] = await tx
      .insert(projects)
      .values(
        TYPES.map((status, i) => ({
          orgId,
          name: `Project ${i}`,
          status,
          priority: i,
          teamIds: [teamId],
          customerId: 'bat',
          leadId: 'saraa',
        })),
      )
      .returning({ id: projects.id });

    await tx.insert(tasks).values([
      ...made.map((status, i) => ({
        orgId,
        teamId,
        number: i + 1,
        name: `Task ${i}`,
        statusId: status.id,
        statusType: status.type,
        priority: i,
        customerId: 'bat',
        assigneeId: 'saraa',
        projectId: i === 0 ? project?.id : null,
      })),
      {
        orgId,
        teamId,
        number: 99,
        name: 'Internal',
        statusId: made[0]?.id ?? '',
        statusType: made[0]?.type ?? STATUS_TYPES.started,
      },
    ]);

    await tx.insert(triages).values([
      { orgId, teamId, number: 1, name: 'Help', customerId: 'bat', priority: 1 },
      {
        orgId,
        teamId,
        number: 2,
        name: 'Spam',
        customerId: 'bat',
        status: STATUS_TYPES.cancelled,
      },
    ]);
  });

describe('customer relations: the views core’s customer filter reads', () => {
  it('has record_id and each field as the manifest types it, granted to core', async () => {
    const orgId = newOrg();
    const found: Record<string, Record<string, string | boolean | undefined>> = {};
    const wanted: Record<string, Record<string, string | boolean>> = {};

    for (const relation of RELATIONS) {
      const columns = new Map(
        (await columnsOf(orgId, relation.view)).map((column) => [column.name, column]),
      );

      const keys = ['record_id', ...relation.fields.map((field) => field.key)];

      found[relation.view] = {
        granted: columns.get('record_id')?.granted,
        ...Object.fromEntries(keys.map((key) => [key, columns.get(key)?.category])),
      };
      wanted[relation.view] = {
        granted: true,
        record_id: 'S',
        ...Object.fromEntries(relation.fields.map((field) => [field.key, CATEGORY[field.type]])),
      };
    }

    expect(found).toEqual(wanted);
  });

  it('reads every status and priority as one of the filter’s choices', async () => {
    const orgId = newOrg();
    const seen: Record<string, unknown[]> = {};
    const options: Record<string, string[]> = {};

    await seed(orgId);

    for (const relation of RELATIONS) {
      const rows = await rowsOf(orgId, relation.view);

      for (const field of relation.fields) {
        if (field.type !== 'select') continue;

        const name = `${relation.view}.${field.key}`;

        seen[name] = [...new Set(rows.map((row) => row[field.key]))].toSorted(byText);
        options[name] = [...field.options].toSorted(byText);
      }
    }

    // Bat's two requests are of two priorities only.
    expect(seen).toEqual({
      ...options,
      'operation_customer_requests.priority': ['No priority', 'Urgent'],
    });
  });

  it('keeps to the customers’ records in the organisation core filters', async () => {
    const orgId = newOrg();
    const other = newOrg();

    await seed(orgId);
    await seed(other);

    // The task without a customer is left out; the other organisation's stay there.
    const tasksOf = await rowsOf(orgId, 'operation_customer_tasks');

    expect(tasksOf).toHaveLength(TYPES.length);
    expect(new Set(tasksOf.map((row) => row.org_id))).toEqual(new Set([orgId]));
    expect(tasksOf.filter((row) => row.project)).toMatchObject([
      { record_id: 'bat', team: 'Support', project: 'Project 0', assignee: 'saraa' },
    ]);
    expect(await rowsOf(orgId, 'operation_customer_projects')).toHaveLength(TYPES.length);
    expect(await rowsOf(orgId, 'operation_customer_requests')).toHaveLength(2);
  });
});
