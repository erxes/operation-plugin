-- Tasks and projects as Data Extensions objects (the manifest's `objects`, src/objects.ts):
-- members add fields to them in core, the record keeps the values in `properties_data` by
-- field id, and core reads them here as `custom_fields`, with the record's own columns for
-- formulas and rollups. They read as their owner, this plugin's role, so the tables' row level
-- security keeps each organisation's. Choices read as the UI shows them, as in
-- 0004_customer_relations.sql.

CREATE VIEW "operation_task_fields" AS
SELECT
  t."org_id",
  t."id",
  t."number",
  t."name",
  CASE t."status_type"
    WHEN 1 THEN 'In progress'
    WHEN 2 THEN 'Todo'
    WHEN 3 THEN 'Backlog'
    WHEN 4 THEN 'Done'
    WHEN 5 THEN 'Cancelled'
  END AS "status",
  CASE t."priority"
    WHEN 0 THEN 'No priority'
    WHEN 1 THEN 'Urgent'
    WHEN 2 THEN 'High'
    WHEN 3 THEN 'Medium'
    WHEN 4 THEN 'Low'
  END AS "priority",
  tm."name" AS "team",
  p."name" AS "project",
  t."assignee_id" AS "assignee",
  t."estimate_point" AS "estimate",
  t."created_at",
  t."start_date",
  t."target_date",
  t."properties_data" AS "custom_fields"
FROM "operation_tasks" t
JOIN "operation_teams" tm ON tm."org_id" = t."org_id" AND tm."id" = t."team_id"
LEFT JOIN "operation_projects" p ON p."org_id" = t."org_id" AND p."id" = t."project_id";
--> statement-breakpoint
CREATE VIEW "operation_project_fields" AS
SELECT
  p."org_id",
  p."id",
  p."name",
  CASE p."status"
    WHEN 1 THEN 'In progress'
    WHEN 2 THEN 'Todo'
    WHEN 3 THEN 'Backlog'
    WHEN 4 THEN 'Done'
    WHEN 5 THEN 'Cancelled'
  END AS "status",
  CASE p."priority"
    WHEN 0 THEN 'No priority'
    WHEN 1 THEN 'Urgent'
    WHEN 2 THEN 'High'
    WHEN 3 THEN 'Medium'
    WHEN 4 THEN 'Low'
  END AS "priority",
  p."lead_id" AS "lead",
  p."created_at",
  p."start_date",
  p."target_date",
  p."properties_data" AS "custom_fields"
FROM "operation_projects" p;
--> statement-breakpoint
GRANT SELECT ON "operation_task_fields", "operation_project_fields" TO erxes_core_reader;
