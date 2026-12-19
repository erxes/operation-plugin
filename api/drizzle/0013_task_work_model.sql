CREATE TABLE "operation_task_relations" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"task_id" text NOT NULL,
	"related_id" text NOT NULL,
	"type" text NOT NULL,
	"created_by" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_task_relations_type_check" CHECK ("operation_task_relations"."type" in ('blocks', 'related', 'duplicate')),
	CONSTRAINT "operation_task_relations_self_check" CHECK ("operation_task_relations"."task_id" <> "operation_task_relations"."related_id")
);
--> statement-breakpoint
CREATE TABLE "operation_task_subscribers" (
	"task_id" text NOT NULL,
	"member_id" text NOT NULL,
	"org_id" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_task_subscribers_pkey" PRIMARY KEY("task_id","member_id")
);
--> statement-breakpoint
ALTER TABLE "operation_tasks" ADD COLUMN "parent_id" text;--> statement-breakpoint
ALTER TABLE "operation_tasks" ADD COLUMN "archived_at" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "operation_teams" ADD COLUMN "auto_archive_months" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "operation_task_relations" ADD CONSTRAINT "operation_task_relations_task_fkey" FOREIGN KEY ("org_id","task_id") REFERENCES "public"."operation_tasks"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_task_relations" ADD CONSTRAINT "operation_task_relations_related_fkey" FOREIGN KEY ("org_id","related_id") REFERENCES "public"."operation_tasks"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_task_subscribers" ADD CONSTRAINT "operation_task_subscribers_task_fkey" FOREIGN KEY ("org_id","task_id") REFERENCES "public"."operation_tasks"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "operation_task_relations_pair_key" ON "operation_task_relations" USING btree (least("task_id", "related_id"),greatest("task_id", "related_id"));--> statement-breakpoint
CREATE INDEX "operation_task_relations_task_idx" ON "operation_task_relations" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "operation_task_relations_related_idx" ON "operation_task_relations" USING btree ("related_id");--> statement-breakpoint
CREATE INDEX "operation_task_subscribers_member_idx" ON "operation_task_subscribers" USING btree ("org_id","member_id");--> statement-breakpoint
ALTER TABLE "operation_tasks" ADD CONSTRAINT "operation_tasks_parent_fkey" FOREIGN KEY ("org_id","parent_id") REFERENCES "public"."operation_tasks"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "operation_tasks_parent_idx" ON "operation_tasks" USING btree ("parent_id");--> statement-breakpoint
ALTER TABLE "operation_teams" ADD CONSTRAINT "operation_teams_auto_archive_months_check" CHECK ("operation_teams"."auto_archive_months" in (0, 1, 3, 6, 12));--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_task_relations');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_task_subscribers');
