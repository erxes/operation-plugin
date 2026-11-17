-- Customers' tasks, projects and requests, as core's customer filter reads them
-- (the manifest's `relations`, src/relations.ts): "tasks ≥ 1 where status is In
-- progress", "a project due in the next 30 days", "a request declined". One row
-- per record; `record_id` is the core customer. They read as their owner, this
-- plugin's role, so the tables' row level security keeps each to the
-- organisation core is filtering. Status and priority read as the UI shows them.

CREATE VIEW "operation_customer_tasks" AS
SELECT
  t."org_id",
  t."customer_id" AS "record_id",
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
  t."created_at",
  t."target_date"
FROM "operation_tasks" t
JOIN "operation_teams" tm ON tm."id" = t."team_id"
LEFT JOIN "operation_projects" p ON p."id" = t."project_id"
WHERE t."customer_id" IS NOT NULL;
--> statement-breakpoint
CREATE VIEW "operation_customer_projects" AS
SELECT
  p."org_id",
  p."customer_id" AS "record_id",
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
  p."target_date"
FROM "operation_projects" p
WHERE p."customer_id" IS NOT NULL;
--> statement-breakpoint
CREATE VIEW "operation_customer_requests" AS
SELECT
  r."org_id",
  r."customer_id" AS "record_id",
  CASE r."status" WHEN 6 THEN 'Waiting' WHEN 5 THEN 'Declined' END AS "status",
  CASE r."priority"
    WHEN 0 THEN 'No priority'
    WHEN 1 THEN 'Urgent'
    WHEN 2 THEN 'High'
    WHEN 3 THEN 'Medium'
    WHEN 4 THEN 'Low'
  END AS "priority",
  tm."name" AS "team",
  r."created_at"
FROM "operation_triages" r
JOIN "operation_teams" tm ON tm."id" = r."team_id"
WHERE r."customer_id" IS NOT NULL;
--> statement-breakpoint
-- Core reads them as erxes_core_reader, its role for plugins' views.
GRANT SELECT ON "operation_customer_tasks", "operation_customer_projects",
  "operation_customer_requests" TO erxes_core_reader;
