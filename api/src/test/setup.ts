import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import { afterAll } from 'vite-plus/test';

// Runs before each test file: a throwaway database owned by a role without
// BYPASSRLS, like the plugin role core creates, migrated from drizzle/.
const adminUrl = process.env.DATA_TEST_URL;

if (!adminUrl) {
  throw new Error(
    'Set DATA_TEST_URL to a Postgres superuser, e.g. postgres://postgres:postgres@127.0.0.1:5432/postgres',
  );
}

const ROLE = 'operation_test';
const database = `operation_test_${randomBytes(4).toString('hex')}`;

// Core's tenant functions, which plugin migrations call, as create-erxes copies them.
const CORE_FUNCTIONS = readFileSync(new URL('./core-functions.sql', import.meta.url), 'utf8');

// Stand-ins for core's event and live functions: they record what the
// plugin sent, for tests to read in withOrg (test/helpers.ts).
const CORE_STAND_INS = `
CREATE TABLE test_core_events (
  id serial PRIMARY KEY, org_id text, type text, payload jsonb, subject_type text,
  subject_id text, summary text, link text, notify jsonb, dedupe_key text, actor_user_id text,
  agent_key_id text, entity_type text, entity_id text, occurred_at timestamptz
);
CREATE TABLE test_core_signals (id serial PRIMARY KEY, org_id text, plugin text, topic text);
CREATE OR REPLACE FUNCTION core_publish_event(
  p_org_id text, p_source text, p_type text, p_payload jsonb DEFAULT '{}'::jsonb,
  p_subject_type text DEFAULT NULL, p_subject_id text DEFAULT NULL, p_summary text DEFAULT NULL,
  p_link text DEFAULT NULL, p_notify jsonb DEFAULT NULL, p_dedupe_key text DEFAULT NULL,
  p_actor_user_id text DEFAULT NULL, p_entity_type text DEFAULT NULL, p_entity_id text DEFAULT NULL,
  p_occurred_at timestamptz DEFAULT NULL, p_agent_key_id text DEFAULT NULL
) RETURNS text LANGUAGE sql SECURITY DEFINER AS $$
  INSERT INTO test_core_events (org_id, type, payload, subject_type, subject_id, summary, link, notify, dedupe_key, actor_user_id, agent_key_id, entity_type, entity_id, occurred_at)
  VALUES (p_org_id, p_type, p_payload, p_subject_type, p_subject_id, p_summary, p_link, p_notify, p_dedupe_key, p_actor_user_id, p_agent_key_id, p_entity_type, p_entity_id, coalesce(p_occurred_at, now()))
  RETURNING id::text
$$;
CREATE OR REPLACE FUNCTION core_live_signal(p_org_id text, p_plugin text, p_topic text, p_user_ids text[] DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER AS $$
  INSERT INTO test_core_signals (org_id, plugin, topic) VALUES (p_org_id, p_plugin, p_topic)
$$;
CREATE TABLE test_core_audit (
  id serial PRIMARY KEY, org_id text, action text, actor_user_id text, target_type text,
  target_id text, target_label text, changes jsonb
);
CREATE OR REPLACE FUNCTION core_record_audit(
  p_org_id text, p_source text, p_action text, p_actor_user_id text DEFAULT NULL,
  p_target_type text DEFAULT NULL, p_target_id text DEFAULT NULL, p_target_label text DEFAULT NULL,
  p_changes jsonb DEFAULT NULL, p_metadata jsonb DEFAULT NULL, p_ip text DEFAULT NULL,
  p_user_agent text DEFAULT NULL
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE v_id int;
BEGIN
  IF p_action NOT LIKE p_source || '.%' THEN
    RAISE EXCEPTION 'core_record_audit: the action must start with "%."', p_source;
  END IF;
  INSERT INTO test_core_audit (org_id, action, actor_user_id, target_type, target_id, target_label, changes)
  VALUES (p_org_id, p_action, p_actor_user_id, p_target_type, p_target_id, p_target_label, p_changes)
  RETURNING id INTO v_id;
  RETURN v_id::text;
END $$;
CREATE TABLE test_core_jobs (
  id serial PRIMARY KEY, org_id text, name text, payload jsonb, run_at timestamptz, dedupe_key text,
  UNIQUE (org_id, name, dedupe_key)
);
CREATE OR REPLACE FUNCTION core_enqueue_job(
  p_org_id text, p_name text, p_payload jsonb DEFAULT '{}'::jsonb, p_run_at timestamptz DEFAULT NULL,
  p_dedupe_key text DEFAULT NULL
) RETURNS text LANGUAGE sql SECURITY DEFINER AS $$
  INSERT INTO test_core_jobs (org_id, name, payload, run_at, dedupe_key)
  VALUES (p_org_id, p_name, p_payload, p_run_at, p_dedupe_key)
  ON CONFLICT DO NOTHING
  RETURNING id::text
$$;
GRANT SELECT ON test_core_events, test_core_signals, test_core_audit, test_core_jobs TO ${ROLE};
GRANT DELETE ON test_core_jobs TO ${ROLE};
SELECT core_enable_tenant_rls('test_core_jobs');
SELECT core_enable_tenant_rls('test_core_events');
SELECT core_enable_tenant_rls('test_core_signals');
SELECT core_enable_tenant_rls('test_core_audit');
`;

const urlOf = (name: string, role?: string) => {
  const url = new URL(adminUrl);

  url.pathname = `/${name}`;

  if (role) {
    url.username = role;
    url.password = role;
  }

  return url.toString();
};

const run = async (url: string, statement: string) => {
  const client = new Client({ connectionString: url });

  await client.connect();

  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
};

await run(
  adminUrl,
  `DO $$ BEGIN CREATE ROLE ${ROLE} LOGIN NOBYPASSRLS PASSWORD '${ROLE}';
   EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL; END $$`,
);

// Core's role for plugins' views (the manifest's `relations`), which migrations grant to.
await run(
  adminUrl,
  `DO $$ BEGIN CREATE ROLE erxes_core_reader NOLOGIN NOBYPASSRLS;
   EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL; END $$`,
);

await run(adminUrl, `CREATE DATABASE ${database} OWNER ${ROLE}`);

await run(urlOf(database), CORE_FUNCTIONS + CORE_STAND_INS);

process.env.DATA_URL = urlOf(database, ROLE);

const { runMigrations } = await import('#/db/migrate.ts');

await runMigrations();

/**
 * Waits until no session is left on `name`, for at most `tries` tenths of a second: an ended
 * pool's sessions take a moment to close on the server.
 */
const closed = async (client: Client, name: string, tries = 50): Promise<void> => {
  const { rows } = await client.query<{ open: number }>(
    'SELECT count(*)::int AS open FROM pg_stat_activity WHERE datname = $1',
    [name],
  );

  if (rows[0]?.open === 0 || tries === 0) return;

  await new Promise((resolve) => {
    setTimeout(resolve, 100);
  });

  return closed(client, name, tries - 1);
};

afterAll(async () => {
  const { pool } = await import('#/db/client.ts');

  await pool.end();

  // Dropping it while the pool's sessions still close kills them, and the clients report it as
  // an unhandled error ("terminating connection due to administrator command").
  const admin = new Client({ connectionString: adminUrl });

  await admin.connect();

  try {
    await closed(admin, database);
    await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
  } finally {
    await admin.end();
  }
});
