import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { is, Table, getTableName } from 'drizzle-orm';
import { toSnakeCase } from 'drizzle-orm/casing';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { MongoClient, ObjectId } from 'mongodb';
import { Pool } from 'pg';
import * as schema from '../api/src/db/schema.ts';
import { IMPORT_MAP } from './import-map.ts';
import { cycleStatistics, mergeTaskTags, noteContentType, noteText } from './import-transforms.ts';

await test('every mapped column and conflict key exists; parents precede children', () => {
  const tables = new Map<string, PgTable>(
    Object.values(schema)
      .filter((value) => is(value, Table))
      .map((table) => [getTableName(table), table]),
  );

  const imported = new Set<string>();

  for (const entry of IMPORT_MAP) {
    const table = tables.get(entry.table);
    assert.ok(table, entry.table);

    const columns = new Set(
      getTableConfig(table).columns.map((column) => toSnakeCase(column.name)),
    );

    const mapped = Object.values(entry.columns);
    assert.equal(new Set(mapped).size, mapped.length, `${entry.table}: duplicate target`);

    for (const name of ['org_id', ...mapped, ...(entry.conflictColumns ?? ['id'])]) {
      assert.ok(columns.has(name), `${entry.table}.${name}`);
    }

    for (const fk of getTableConfig(table).foreignKeys) {
      assert.ok(
        imported.has(getTableName(fk.reference().foreignTable)),
        `${entry.table}: parent must be imported first`,
      );
    }

    imported.add(entry.table);
  }

  assert.equal(IMPORT_MAP.length, 10);
  assert.equal(
    IMPORT_MAP.find((entry) => entry.collection === 'operation_triage')?.table,
    'operation_triages',
  );
});

await test('task labels merge with tags, deduplicating ObjectIds and strings without mutating the source', () => {
  const id = new ObjectId();
  const document = { tagIds: [id.toHexString(), 'tag'], labelIds: [id, 'label', 'tag'] };
  assert.deepEqual(mergeTaskTags(document).tagIds, [id.toHexString(), 'tag', 'label']);
  assert.deepEqual(document.labelIds, [id, 'label', 'tag']);
  assert.deepEqual(mergeTaskTags({}).tagIds, []);
  assert.throws(() => mergeTaskTags({ labelIds: 'invalid' }), /arrays/);
});

await test('an old ended cycle’s statistics take the shape cycles.get returns', () => {
  const chartData = {
    totalScope: 3,
    chartData: [{ date: '2025-01-06', started: 1, completed: 0 }],
  };

  const member = { assigneeId: 'u1', totalScope: 3, totalStartedScope: 1, totalCompletedScope: 0 };
  const project = { ...member, assigneeId: undefined, projectId: null };

  assert.deepEqual(
    cycleStatistics({
      name: 'Cycle 1',
      statistics: {
        chartData,
        progress: {},
        progressByMember: [member],
        progressByProject: [project],
      },
    }).statistics,
    {
      chart: chartData,
      progress: { totalScope: 0, totalStartedScope: 0, totalCompletedScope: 0 },
      progressByMember: [member],
      progressByProject: [
        { projectId: null, totalScope: 3, totalStartedScope: 1, totalCompletedScope: 0 },
      ],
    },
  );
  assert.deepEqual(cycleStatistics({ name: 'Open cycle' }), { name: 'Open cycle' });
  assert.throws(() => cycleStatistics({ statistics: { progress: {} } }));
});

await test('notes infer each parent type and reject orphaned or ambiguous references', async () => {
  const source = new MongoClient('mongodb://127.0.0.1:1').db('synthetic');
  const id = new ObjectId();
  let parents: string[] = [];

  const method = mock.method(source, 'collection', (name: string) => ({
    findOne: async ({ _id: { $in: candidates } }: { _id: { $in: (string | ObjectId)[] } }) => {
      assert.ok(candidates.some((value) => value instanceof ObjectId && value.equals(id)));
      assert.ok(candidates.includes(id.toHexString()));

      return parents.includes(name) ? { _id: id } : null;
    },
  }));

  try {
    for (const [collection, type] of [
      ['operation_tasks', 'task'],
      ['operation_projects', 'project'],
      ['operation_triage', 'triage'],
    ] as const) {
      parents = [collection];
      assert.equal((await noteContentType({ contentId: id }, source)).contentType, type);
      assert.equal(
        (await noteContentType({ contentId: id.toHexString() }, source)).contentType,
        type,
      );
    }

    parents = [];
    await assert.rejects(noteContentType({ contentId: id }, source), /found 0/);
    parents = ['operation_tasks', 'operation_projects'];
    await assert.rejects(noteContentType({ contentId: id }, source), /found 2/);
    await assert.rejects(noteContentType({}, source), /no valid contentId/);
  } finally {
    method.mock.restore();
  }
});

await test('the importer supplies orgs, preserves ids/JSON/arrays, uses defaults and composite conflict keys', async () => {
  const mongo = new MongoClient('mongodb://127.0.0.1:1');
  const source = mongo.db('synthetic');
  const id = new ObjectId();

  const documents: Record<string, Record<string, unknown>[]> = {
    operation_team_members: [{ teamId: id, memberId: 'member' }],
    operation_tasks: [
      { _id: id, tagIds: ['tag'], labelIds: ['tag', 'label'], propertiesData: { owner: id } },
      { _id: 'task-2', description: null },
    ],
  };

  const inserts: { sql: string; parameters: unknown[] }[] = [];
  const tables = Object.values(schema).filter((value) => is(value, PgTable));

  const mocks = [
    mock.method(MongoClient, 'connect', async () => mongo),
    mock.method(mongo, 'db', () => source),
    mock.method(mongo, 'close', async () => {}),
    mock.method(source, 'collection', (name: string) => ({
      find: async function* () {
        yield* documents[name] ?? [];
      },
    })),
    mock.method(Pool.prototype, 'query', async (_sql: string, parameters: string[]) => {
      const table = tables.find((candidate) => getTableName(candidate) === parameters[0]);
      assert.ok(table);

      return {
        rows: getTableConfig(table).columns.map((column) => ({
          column_name: toSnakeCase(column.name),
          data_type:
            column.dataType === 'array' ? 'ARRAY' : column.dataType === 'json' ? 'jsonb' : 'text',
        })),
      };
    }),
    mock.method(Pool.prototype, 'connect', async () => ({
      query: async (sql: string, parameters: unknown[] = []) => {
        if (sql.startsWith('INSERT')) inserts.push({ sql, parameters });

        return { rowCount: 1 };
      },
      release: () => {},
    })),
    mock.method(Pool.prototype, 'end', async () => {}),
  ];

  const previous = {
    MONGO_URL: process.env.MONGO_URL,
    DATA_URL: process.env.DATA_URL,
    ORG_ID: process.env.ORG_ID,
  };

  const argv = process.argv;
  process.env.MONGO_URL = 'mongodb://127.0.0.1:1';
  process.env.DATA_URL = 'postgres://synthetic';
  process.env.ORG_ID = 'synthetic-org';
  process.argv = process.argv.slice(0, 2);

  try {
    await import(new URL('../scripts/import-mongo.ts?synthetic-test', import.meta.url).href);
    assert.equal(inserts.length, 2);
    assert.match(inserts[0]?.sql ?? '', /ON CONFLICT \("team_id", "member_id"\) DO NOTHING/);
    assert.deepEqual(inserts[0]?.parameters, ['synthetic-org', 'member', id.toHexString()]);
    const task = inserts[1];
    assert.ok(task);
    assert.match(task.sql, /DEFAULT/);
    assert.match(task.sql, /ON CONFLICT \("id"\) DO NOTHING/);
    assert.deepEqual(task.parameters, [
      'synthetic-org',
      id.toHexString(),
      ['tag', 'label'],
      JSON.stringify({ owner: id.toHexString() }),
      'synthetic-org',
      'task-2',
      null,
      [],
    ]);
    const placeholders = [...task.sql.matchAll(/\$(\d+)/g)].map((match) => Number(match[1]));
    assert.deepEqual(
      placeholders,
      task.parameters.map((_, index) => index + 1),
    );
  } finally {
    for (const method of mocks) method.mock.restore();

    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }

    process.argv = argv;
  }
});

await test("an old note's blocks become core's plain-text body", () => {
  const blocks = [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Ask ' },
        { type: 'mention', props: { fullName: 'Bat', _id: 'u1' } },
        { type: 'text', text: ' about ' },
        { type: 'link', href: 'https://x.test', content: [{ type: 'text', text: 'the spec' }] },
      ],
      children: [{ type: 'bulletListItem', content: [{ type: 'text', text: 'nested' }] }],
    },
    { type: 'image', content: undefined },
    { type: 'table', content: { type: 'tableContent', rows: [] } },
  ];

  assert.equal(noteText(JSON.stringify(blocks)), 'Ask @Bat about the spec\nnested');
  assert.equal(noteText('  plain words '), 'plain words');
  assert.equal(noteText('{"not":"blocks"}'), '{"not":"blocks"}');
});
