-- Every foreign key includes org_id, so a row only points at a row of its own organisation:
-- foreign key checks don't see row-level security. The (org_id, id) keys come first, as the
-- new foreign keys reference them. Tasks' cycle and milestone keys no longer set null on
-- delete, since that would clear org_id too: removing a cycle or milestone clears its tasks'.
ALTER TABLE "operation_cycles" DROP CONSTRAINT "operation_cycles_team_id_operation_teams_id_fk";
--> statement-breakpoint
ALTER TABLE "operation_milestones" DROP CONSTRAINT "operation_milestones_project_id_operation_projects_id_fk";
--> statement-breakpoint
ALTER TABLE "operation_statuses" DROP CONSTRAINT "operation_statuses_team_id_operation_teams_id_fk";
--> statement-breakpoint
ALTER TABLE "operation_tasks" DROP CONSTRAINT "operation_tasks_team_id_operation_teams_id_fk";
--> statement-breakpoint
ALTER TABLE "operation_tasks" DROP CONSTRAINT "operation_tasks_status_id_operation_statuses_id_fk";
--> statement-breakpoint
ALTER TABLE "operation_tasks" DROP CONSTRAINT "operation_tasks_cycle_id_operation_cycles_id_fk";
--> statement-breakpoint
ALTER TABLE "operation_tasks" DROP CONSTRAINT "operation_tasks_project_id_operation_projects_id_fk";
--> statement-breakpoint
ALTER TABLE "operation_tasks" DROP CONSTRAINT "operation_tasks_milestone_id_operation_milestones_id_fk";
--> statement-breakpoint
ALTER TABLE "operation_team_members" DROP CONSTRAINT "operation_team_members_team_id_operation_teams_id_fk";
--> statement-breakpoint
ALTER TABLE "operation_templates" DROP CONSTRAINT "operation_templates_team_id_operation_teams_id_fk";
--> statement-breakpoint
ALTER TABLE "operation_triages" DROP CONSTRAINT "operation_triages_team_id_operation_teams_id_fk";
--> statement-breakpoint
ALTER TABLE "operation_cycles" ADD CONSTRAINT "operation_cycles_org_id_key" UNIQUE("org_id","id");
--> statement-breakpoint
ALTER TABLE "operation_milestones" ADD CONSTRAINT "operation_milestones_org_id_key" UNIQUE("org_id","id");
--> statement-breakpoint
ALTER TABLE "operation_projects" ADD CONSTRAINT "operation_projects_org_id_key" UNIQUE("org_id","id");
--> statement-breakpoint
ALTER TABLE "operation_statuses" ADD CONSTRAINT "operation_statuses_org_id_key" UNIQUE("org_id","id");
--> statement-breakpoint
ALTER TABLE "operation_teams" ADD CONSTRAINT "operation_teams_org_id_key" UNIQUE("org_id","id");
--> statement-breakpoint
ALTER TABLE "operation_cycles" ADD CONSTRAINT "operation_cycles_team_fkey" FOREIGN KEY ("org_id","team_id") REFERENCES "public"."operation_teams"("org_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "operation_milestones" ADD CONSTRAINT "operation_milestones_project_fkey" FOREIGN KEY ("org_id","project_id") REFERENCES "public"."operation_projects"("org_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "operation_statuses" ADD CONSTRAINT "operation_statuses_team_fkey" FOREIGN KEY ("org_id","team_id") REFERENCES "public"."operation_teams"("org_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "operation_tasks" ADD CONSTRAINT "operation_tasks_team_fkey" FOREIGN KEY ("org_id","team_id") REFERENCES "public"."operation_teams"("org_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "operation_tasks" ADD CONSTRAINT "operation_tasks_status_fkey" FOREIGN KEY ("org_id","status_id") REFERENCES "public"."operation_statuses"("org_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "operation_tasks" ADD CONSTRAINT "operation_tasks_cycle_fkey" FOREIGN KEY ("org_id","cycle_id") REFERENCES "public"."operation_cycles"("org_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "operation_tasks" ADD CONSTRAINT "operation_tasks_project_fkey" FOREIGN KEY ("org_id","project_id") REFERENCES "public"."operation_projects"("org_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "operation_tasks" ADD CONSTRAINT "operation_tasks_milestone_fkey" FOREIGN KEY ("org_id","milestone_id") REFERENCES "public"."operation_milestones"("org_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "operation_team_members" ADD CONSTRAINT "operation_team_members_team_fkey" FOREIGN KEY ("org_id","team_id") REFERENCES "public"."operation_teams"("org_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "operation_templates" ADD CONSTRAINT "operation_templates_team_fkey" FOREIGN KEY ("org_id","team_id") REFERENCES "public"."operation_teams"("org_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "operation_triages" ADD CONSTRAINT "operation_triages_team_fkey" FOREIGN KEY ("org_id","team_id") REFERENCES "public"."operation_teams"("org_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "operation_cycles_team_active_key" ON "operation_cycles" USING btree ("team_id") WHERE "operation_cycles"."is_active";
--> statement-breakpoint
CREATE INDEX "operation_projects_customer_idx" ON "operation_projects" USING btree ("org_id","customer_id") WHERE "operation_projects"."customer_id" is not null;
--> statement-breakpoint
CREATE INDEX "operation_projects_company_idx" ON "operation_projects" USING btree ("org_id","company_id") WHERE "operation_projects"."company_id" is not null;
--> statement-breakpoint
CREATE INDEX "operation_tasks_customer_idx" ON "operation_tasks" USING btree ("org_id","customer_id") WHERE "operation_tasks"."customer_id" is not null;
--> statement-breakpoint
CREATE INDEX "operation_tasks_company_idx" ON "operation_tasks" USING btree ("org_id","company_id") WHERE "operation_tasks"."company_id" is not null;
--> statement-breakpoint
CREATE INDEX "operation_triages_customer_idx" ON "operation_triages" USING btree ("org_id","customer_id") WHERE "operation_triages"."customer_id" is not null;
--> statement-breakpoint
CREATE INDEX "operation_triages_company_idx" ON "operation_triages" USING btree ("org_id","company_id") WHERE "operation_triages"."company_id" is not null;
