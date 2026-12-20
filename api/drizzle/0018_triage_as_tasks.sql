-- Triage the Linear way: a request is a task in its team's Triage status, numbered with the
-- team's tasks, and accepting it only moves it on. Waiting requests become tasks in a new Triage
-- status (the backlog if the team no longer takes triage), declined ones cancelled tasks with
-- their reason, and duplicates cancelled tasks related to the task they repeat. Each keeps its
-- id, so its GitHub issue stays with it; its number continues after the team's tasks.
ALTER TABLE "operation_statuses" DROP CONSTRAINT "operation_statuses_type_check";--> statement-breakpoint
ALTER TABLE "operation_statuses" ADD CONSTRAINT "operation_statuses_type_check" CHECK ("operation_statuses"."type" between 1 and 6);--> statement-breakpoint
ALTER TABLE "operation_tasks" ADD COLUMN "decline_reason" text;--> statement-breakpoint
ALTER TABLE "operation_tasks" ADD COLUMN "snoozed_until" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "operation_github_links" DROP CONSTRAINT "operation_github_links_one_record";--> statement-breakpoint
-- The copy covers every organisation, so row-level security steps aside until it is done.
ALTER TABLE "operation_teams" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "operation_statuses" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "operation_tasks" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "operation_triages" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "operation_task_relations" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "operation_task_subscribers" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "operation_github_links" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
INSERT INTO "operation_statuses" ("id", "org_id", "team_id", "name", "color", "type", "order")
SELECT gen_random_uuid()::text, tm."org_id", tm."id", 'Triage', '#F97316', 6, 0
FROM "operation_teams" tm
WHERE tm."triage_enabled";--> statement-breakpoint
INSERT INTO "operation_tasks" (
  "id", "org_id", "team_id", "number", "name", "description", "status_id", "status_type",
  "status_changed_at", "priority", "created_by", "tag_ids", "customer_id", "company_id",
  "decline_reason", "snoozed_until", "sort_order", "created_at", "updated_at"
)
SELECT
  r."id", r."org_id", r."team_id",
  coalesce((SELECT max(t."number") FROM "operation_tasks" t WHERE t."team_id" = r."team_id"), 0)
    + row_number() OVER (PARTITION BY r."team_id" ORDER BY r."number"),
  r."name", r."description", st."id", st."type",
  CASE WHEN r."status" = 6 THEN r."created_at" ELSE r."updated_at" END,
  r."priority", r."created_by", r."tag_ids", r."customer_id", r."company_id",
  CASE WHEN r."status" = 5 AND r."duplicate_of_id" IS NULL THEN r."decline_reason" END,
  CASE WHEN r."status" = 6 THEN r."snoozed_until" END,
  coalesce((SELECT min(t."sort_order") FROM "operation_tasks" t WHERE t."org_id" = r."org_id"), 0)
    - row_number() OVER (PARTITION BY r."org_id" ORDER BY r."created_at", r."id"),
  r."created_at", r."updated_at"
FROM "operation_triages" r
CROSS JOIN LATERAL (
  SELECT s."id", s."type" FROM "operation_statuses" s
  WHERE s."team_id" = r."team_id"
    AND s."type" = ANY (CASE WHEN r."status" = 6 THEN ARRAY[6, 3] ELSE ARRAY[5] END)
  ORDER BY s."type" DESC, s."order", s."created_at"
  LIMIT 1
) st;--> statement-breakpoint
INSERT INTO "operation_task_relations" ("id", "org_id", "task_id", "related_id", "type", "created_at")
SELECT gen_random_uuid()::text, r."org_id", r."id", r."duplicate_of_id", 'duplicate', r."updated_at"
FROM "operation_triages" r
JOIN "operation_tasks" t ON t."id" = r."duplicate_of_id" AND t."org_id" = r."org_id"
WHERE r."status" = 5
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "operation_task_subscribers" ("task_id", "member_id", "org_id")
SELECT r."id", r."created_by", r."org_id" FROM "operation_triages" r
WHERE r."created_by" IS NOT NULL
ON CONFLICT DO NOTHING;--> statement-breakpoint
UPDATE "operation_github_links" SET "task_id" = "triage_id" WHERE "triage_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "operation_teams" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "operation_statuses" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "operation_tasks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "operation_task_relations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "operation_task_subscribers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "operation_github_links" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Core's customer filter: a customer's requests are their tasks waiting in triage or declined
-- from it (with a reason, or as a duplicate). Same columns, so the view keeps its grant. Tasks
-- waiting in triage aren't the customer's tasks yet.
CREATE OR REPLACE VIEW "operation_customer_requests" AS
SELECT
  t."org_id",
  t."customer_id" AS "record_id",
  CASE t."status_type" WHEN 6 THEN 'Waiting' ELSE 'Declined' END AS "status",
  CASE t."priority"
    WHEN 0 THEN 'No priority'
    WHEN 1 THEN 'Urgent'
    WHEN 2 THEN 'High'
    WHEN 3 THEN 'Medium'
    WHEN 4 THEN 'Low'
  END AS "priority",
  tm."name" AS "team",
  t."created_at"
FROM "operation_tasks" t
JOIN "operation_teams" tm ON tm."id" = t."team_id"
WHERE t."customer_id" IS NOT NULL
  AND (
    t."status_type" = 6
    OR (t."status_type" = 5 AND t."decline_reason" IS NOT NULL)
    OR (t."status_type" = 5 AND EXISTS (
      SELECT 1 FROM "operation_task_relations" d
      WHERE d."task_id" = t."id" AND d."type" = 'duplicate'
    ))
  );--> statement-breakpoint
CREATE OR REPLACE VIEW "operation_customer_tasks" AS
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
WHERE t."customer_id" IS NOT NULL AND t."status_type" <> 6;--> statement-breakpoint
-- No CASCADE: a dependent object stops the drop.
ALTER TABLE "operation_github_links" DROP CONSTRAINT "operation_github_links_triage_fkey";--> statement-breakpoint
DROP TABLE "operation_triages";--> statement-breakpoint
DROP INDEX "operation_github_links_triage_issue_key";--> statement-breakpoint
DROP INDEX "operation_github_links_triage_idx";--> statement-breakpoint
DROP INDEX "operation_github_links_task_issue_key";--> statement-breakpoint
ALTER TABLE "operation_github_links" DROP COLUMN "triage_id";--> statement-breakpoint
ALTER TABLE "operation_github_links" ALTER COLUMN "task_id" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "operation_github_links_task_issue_key" ON "operation_github_links" USING btree ("org_id","task_id") WHERE "operation_github_links"."kind" = 'issue';
