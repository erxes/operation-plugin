CREATE TABLE "operation_task_recurrences" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"task_id" text NOT NULL,
	"frequency" text NOT NULL,
	"interval" integer DEFAULT 1 NOT NULL,
	"weekdays" integer[] DEFAULT '{}' NOT NULL,
	"start_on" date NOT NULL,
	"next_on" date NOT NULL,
	"due_after_days" integer,
	"last_task_id" text,
	"created_by" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_task_recurrences_frequency_check" CHECK ("operation_task_recurrences"."frequency" in ('daily', 'weekly', 'monthly')),
	CONSTRAINT "operation_task_recurrences_interval_check" CHECK ("operation_task_recurrences"."interval" between 1 and 365),
	CONSTRAINT "operation_task_recurrences_due_check" CHECK ("operation_task_recurrences"."due_after_days" is null or "operation_task_recurrences"."due_after_days" between 0 and 365)
);
--> statement-breakpoint
ALTER TABLE "operation_task_recurrences" ADD CONSTRAINT "operation_task_recurrences_task_fkey" FOREIGN KEY ("org_id","task_id") REFERENCES "public"."operation_tasks"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "operation_task_recurrences_task_key" ON "operation_task_recurrences" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "operation_task_recurrences_next_idx" ON "operation_task_recurrences" USING btree ("org_id","next_on");--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_task_recurrences');
