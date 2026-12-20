CREATE TABLE "operation_time_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"task_id" text NOT NULL,
	"member_id" text NOT NULL,
	"started_at" timestamp (3) with time zone NOT NULL,
	"seconds" integer,
	"note" text,
	"created_by" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_time_entries_seconds_check" CHECK ("operation_time_entries"."seconds" is null or "operation_time_entries"."seconds" > 0)
);
--> statement-breakpoint
ALTER TABLE "operation_time_entries" ADD CONSTRAINT "operation_time_entries_task_fkey" FOREIGN KEY ("org_id","task_id") REFERENCES "public"."operation_tasks"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "operation_time_entries_running_key" ON "operation_time_entries" USING btree ("org_id","member_id") WHERE "operation_time_entries"."seconds" is null;--> statement-breakpoint
CREATE INDEX "operation_time_entries_task_idx" ON "operation_time_entries" USING btree ("task_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "operation_time_entries_member_idx" ON "operation_time_entries" USING btree ("org_id","member_id","started_at");--> statement-breakpoint
CREATE INDEX "operation_time_entries_org_started_idx" ON "operation_time_entries" USING btree ("org_id","started_at");--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_time_entries');
