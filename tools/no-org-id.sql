-- The plugin's tables without org_id, each with the reason; tools/check-rls.sql
-- reads them. A tenant_key names the column the table's tenant policy keys on
-- (core_enable_tenant_rls's second argument).
insert into no_org_id (table_name, tenant_key, reason) values
  ('operation_orgs', 'scope', 'The organisations Operation serves, which standalone Operation finds by subdomain: one row per organisation, keyed on scope, always ''operation'', so only the registry''s own transaction (app.org_id = ''operation'') sees it.');
