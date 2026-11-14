CREATE TABLE "operation_action_runs" (
	"org_id" text NOT NULL,
	"key" text NOT NULL,
	"type" text NOT NULL,
	"output" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_action_runs_pkey" PRIMARY KEY("org_id","key")
);
--> statement-breakpoint
CREATE TABLE "operation_activities" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"content_id" text NOT NULL,
	"module" text NOT NULL,
	"action" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operation_cycles" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
	"number" integer NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"start_date" timestamp with time zone NOT NULL,
	"end_date" timestamp with time zone NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL,
	"is_completed" boolean DEFAULT false NOT NULL,
	"statistics" jsonb,
	"unfinished_task_ids" text[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_cycles_dates_check" CHECK ("operation_cycles"."start_date" <= "operation_cycles"."end_date")
);
--> statement-breakpoint
CREATE TABLE "operation_milestones" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"project_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"target_date" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operation_notes" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"content_type" text NOT NULL,
	"content_id" text NOT NULL,
	"content" text NOT NULL,
	"mentions" text[] DEFAULT '{}' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operation_projects" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"icon" text,
	"status" integer DEFAULT 3 NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"team_ids" text[] NOT NULL,
	"tag_ids" text[] DEFAULT '{}' NOT NULL,
	"lead_id" text,
	"member_ids" text[] DEFAULT '{}' NOT NULL,
	"customer_id" text,
	"company_id" text,
	"start_date" timestamp with time zone,
	"target_date" timestamp with time zone,
	"converted_from_id" text,
	"properties_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_projects_has_team" CHECK (cardinality("operation_projects"."team_ids") > 0)
);
--> statement-breakpoint
CREATE TABLE "operation_settings" (
	"org_id" text PRIMARY KEY NOT NULL,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operation_statuses" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"color" text NOT NULL,
	"type" integer NOT NULL,
	"order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_statuses_type_check" CHECK ("operation_statuses"."type" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "operation_tags" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"color" text DEFAULT '#6B7280' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operation_tasks" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
	"number" integer NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"status_id" text NOT NULL,
	"status_type" integer NOT NULL,
	"status_changed_at" timestamp with time zone,
	"priority" integer DEFAULT 0 NOT NULL,
	"assignee_id" text,
	"created_by" text,
	"tag_ids" text[] DEFAULT '{}' NOT NULL,
	"customer_id" text,
	"company_id" text,
	"start_date" timestamp with time zone,
	"target_date" timestamp with time zone,
	"cycle_id" text,
	"project_id" text,
	"milestone_id" text,
	"estimate_point" integer,
	"properties_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operation_team_members" (
	"team_id" text NOT NULL,
	"member_id" text NOT NULL,
	"org_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_team_members_pkey" PRIMARY KEY("team_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "operation_teams" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"icon" text DEFAULT 'IconUsersGroup' NOT NULL,
	"estimate_type" integer DEFAULT 1 NOT NULL,
	"cycle_enabled" boolean DEFAULT false NOT NULL,
	"triage_enabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_teams_estimate_type_check" CHECK ("operation_teams"."estimate_type" between 1 and 4)
);
--> statement-breakpoint
CREATE TABLE "operation_templates" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
	"name" text NOT NULL,
	"defaults" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operation_triages" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
	"number" integer NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"status" integer DEFAULT 6 NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"tag_ids" text[] DEFAULT '{}' NOT NULL,
	"customer_id" text,
	"company_id" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "operation_cycles" ADD CONSTRAINT "operation_cycles_team_id_operation_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."operation_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_milestones" ADD CONSTRAINT "operation_milestones_project_id_operation_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."operation_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_statuses" ADD CONSTRAINT "operation_statuses_team_id_operation_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."operation_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_tasks" ADD CONSTRAINT "operation_tasks_team_id_operation_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."operation_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_tasks" ADD CONSTRAINT "operation_tasks_status_id_operation_statuses_id_fk" FOREIGN KEY ("status_id") REFERENCES "public"."operation_statuses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_tasks" ADD CONSTRAINT "operation_tasks_cycle_id_operation_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."operation_cycles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_tasks" ADD CONSTRAINT "operation_tasks_project_id_operation_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."operation_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_tasks" ADD CONSTRAINT "operation_tasks_milestone_id_operation_milestones_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."operation_milestones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_team_members" ADD CONSTRAINT "operation_team_members_team_id_operation_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."operation_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_templates" ADD CONSTRAINT "operation_templates_team_id_operation_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."operation_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_triages" ADD CONSTRAINT "operation_triages_team_id_operation_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."operation_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "operation_activities_content_idx" ON "operation_activities" USING btree ("content_id","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "operation_cycles_team_number_key" ON "operation_cycles" USING btree ("team_id","number");--> statement-breakpoint
CREATE INDEX "operation_cycles_team_start_idx" ON "operation_cycles" USING btree ("team_id","start_date");--> statement-breakpoint
CREATE INDEX "operation_milestones_project_idx" ON "operation_milestones" USING btree ("project_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "operation_notes_content_idx" ON "operation_notes" USING btree ("content_id","created_at");--> statement-breakpoint
CREATE INDEX "operation_projects_org_status_idx" ON "operation_projects" USING btree ("org_id","status","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "operation_projects_team_ids_idx" ON "operation_projects" USING gin ("team_ids");--> statement-breakpoint
CREATE UNIQUE INDEX "operation_projects_converted_from_key" ON "operation_projects" USING btree ("converted_from_id") WHERE "operation_projects"."converted_from_id" is not null;--> statement-breakpoint
CREATE INDEX "operation_statuses_team_idx" ON "operation_statuses" USING btree ("team_id","type","order");--> statement-breakpoint
CREATE UNIQUE INDEX "operation_tags_org_name_key" ON "operation_tags" USING btree ("org_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "operation_tasks_team_number_key" ON "operation_tasks" USING btree ("team_id","number");--> statement-breakpoint
CREATE INDEX "operation_tasks_org_updated_idx" ON "operation_tasks" USING btree ("org_id","updated_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "operation_tasks_status_idx" ON "operation_tasks" USING btree ("status_id");--> statement-breakpoint
CREATE INDEX "operation_tasks_assignee_idx" ON "operation_tasks" USING btree ("org_id","assignee_id");--> statement-breakpoint
CREATE INDEX "operation_tasks_project_idx" ON "operation_tasks" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "operation_tasks_cycle_idx" ON "operation_tasks" USING btree ("cycle_id");--> statement-breakpoint
CREATE INDEX "operation_tasks_milestone_idx" ON "operation_tasks" USING btree ("milestone_id");--> statement-breakpoint
CREATE INDEX "operation_team_members_member_idx" ON "operation_team_members" USING btree ("org_id","member_id");--> statement-breakpoint
CREATE INDEX "operation_teams_org_created_idx" ON "operation_teams" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE INDEX "operation_templates_team_idx" ON "operation_templates" USING btree ("team_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "operation_triages_team_number_key" ON "operation_triages" USING btree ("team_id","number");--> statement-breakpoint
CREATE INDEX "operation_triages_org_created_idx" ON "operation_triages" USING btree ("org_id","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_action_runs');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_activities');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_cycles');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_milestones');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_notes');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_projects');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_settings');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_statuses');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_tags');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_tasks');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_team_members');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_teams');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_templates');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_triages');
