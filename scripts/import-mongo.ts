// Copies one organisation's Operation data from old erxes (Mongo) into this plugin's tables:
// the 3.x Operation collections, and the 1.x/2.x task cards with their boards, pipelines,
// stages, labels, checklists and conformities, including the old v1 copy `erxes_office`.
//
//   MONGO_URL=mongodb://… DATA_URL=postgres://… ORG_ID=<core org id> \
//     pnpm migrate:import [--write] [--only <step>] [--limit <n>] [--report <dir>]
//
// It reads Mongo and never writes there. Without --write it is a dry run: every row is inserted
// and checked in one transaction that is rolled back. Ids stay the same, rows already copied are
// skipped, so a second run copies 0. Users, customers, companies and fields go through
// `officenext_import.id_map` (the core importer's), so run core's importer first.
// The report (reports/Operation-plugin-*.json) lists per source collection what was copied and
// what was skipped or dropped, and why. migration/import-map.ts lists the steps.
import { parseArgs } from 'node:util';
import { MongoClient } from 'mongodb';
import { Pool } from 'pg';
import { ID_MAP_DDL, IdMap } from '../migration/id-map.ts';
import { LEFT_OUT, STEPS } from '../migration/import-map.ts';
import { Report } from '../migration/report.ts';
import { loadCardSource } from '../migration/source.ts';
import { Target } from '../migration/target.ts';
import { Writer } from '../migration/writer.ts';

const { values: args } = parseArgs({
  options: {
    write: { type: 'boolean', default: false },
    only: { type: 'string' },
    limit: { type: 'string' },
    report: { type: 'string', default: 'reports' },
  },
});

const { MONGO_URL, DATA_URL, ORG_ID } = process.env;

if (!MONGO_URL || !DATA_URL || !ORG_ID) {
  console.error('Set MONGO_URL, DATA_URL and ORG_ID.');
  process.exit(1);
}

if (args.only && !(args.only in STEPS)) {
  console.error(`--only takes one of: ${Object.keys(STEPS).join(', ')}`);
  process.exit(1);
}

const limit = args.limit ? Number(args.limit) : undefined;
const mongo = await MongoClient.connect(MONGO_URL);
const pool = new Pool({ connectionString: DATA_URL, application_name: 'operation-import' });
const client = await pool.connect();
const report = new Report();
const writer = new Writer(client, ORG_ID, args.write);

try {
  await writer.start();
  await writer.query(ID_MAP_DDL);

  const source = { main: mongo.db('erxes'), office: mongo.db('erxes_office') };
  const target = await Target.load(writer.db, ORG_ID);
  const ids = new IdMap(writer);
  const cards = await loadCardSource(source, report);

  const tagOf = (id: string) => {
    if (target.tags.has(id)) return id;

    const name = cards.tagNames.get(id);

    return name ? (target.tagsByName.get(name.toLowerCase()) ?? null) : null;
  };

  const ctx = { orgId: ORG_ID, target, idOf: ids.get.bind(ids), tagOf };
  const run = { mongo: source, writer, report, ctx, ids, cards, limit };

  for (const [name, step] of Object.entries(STEPS)) {
    if (args.only && args.only !== name) continue;

    const started = Date.now();

    await step(run);
    console.info(`${name}: ${Date.now() - started} ms`);
  }

  for (const { db, collection, target: table, reason } of LEFT_OUT) {
    const count = await mongo.db(db).collection(collection).countDocuments();

    report.note(`${db}.${collection}`, table, reason, count);
  }

  await writer.finish();
} catch (error) {
  await writer.finish();
  throw error;
} finally {
  client.release();
  await pool.end();
  await mongo.close();
}

report.print();

console.info(`Report: ${report.save(args.report, args.write)}`);

console.info(args.write ? 'Copied.' : 'Dry run: nothing changed. Run again with --write to copy.');
