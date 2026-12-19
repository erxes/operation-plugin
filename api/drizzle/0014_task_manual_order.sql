ALTER TABLE "operation_tasks" ADD COLUMN "sort_order" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "operation_tasks_org_sort_idx" ON "operation_tasks" USING btree ("org_id","sort_order","id");--> statement-breakpoint
-- Tasks start in their newest-first order.
UPDATE "operation_tasks" t SET "sort_order" = ranked.position
FROM (
  SELECT "id", row_number() OVER (PARTITION BY "org_id" ORDER BY "created_at" DESC, "id" DESC) AS position
  FROM "operation_tasks"
) ranked
WHERE t."id" = ranked."id";
