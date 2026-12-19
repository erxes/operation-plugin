CREATE TABLE "operation_initiative_projects" (
	"initiative_id" text NOT NULL,
	"project_id" text NOT NULL,
	"org_id" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_initiative_projects_pkey" PRIMARY KEY("initiative_id","project_id")
);
--> statement-breakpoint
CREATE TABLE "operation_initiatives" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'planned' NOT NULL,
	"owner_id" text,
	"target_date" timestamp (3) with time zone,
	"created_by" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_initiatives_org_id_key" UNIQUE("org_id","id"),
	CONSTRAINT "operation_initiatives_status_check" CHECK ("operation_initiatives"."status" in ('planned', 'active', 'completed'))
);
--> statement-breakpoint
CREATE TABLE "operation_project_updates" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"project_id" text NOT NULL,
	"health" text NOT NULL,
	"body" text NOT NULL,
	"created_by" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_project_updates_health_check" CHECK ("operation_project_updates"."health" in ('onTrack', 'atRisk', 'offTrack'))
);
--> statement-breakpoint
ALTER TABLE "operation_projects" ADD COLUMN "health" text;--> statement-breakpoint
ALTER TABLE "operation_projects" ADD COLUMN "health_updated_at" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "operation_initiative_projects" ADD CONSTRAINT "operation_initiative_projects_initiative_fkey" FOREIGN KEY ("org_id","initiative_id") REFERENCES "public"."operation_initiatives"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_initiative_projects" ADD CONSTRAINT "operation_initiative_projects_project_fkey" FOREIGN KEY ("org_id","project_id") REFERENCES "public"."operation_projects"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_project_updates" ADD CONSTRAINT "operation_project_updates_project_fkey" FOREIGN KEY ("org_id","project_id") REFERENCES "public"."operation_projects"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "operation_initiative_projects_project_idx" ON "operation_initiative_projects" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "operation_initiatives_org_name_idx" ON "operation_initiatives" USING btree ("org_id",lower("name"));--> statement-breakpoint
CREATE INDEX "operation_project_updates_project_idx" ON "operation_project_updates" USING btree ("project_id","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
ALTER TABLE "operation_projects" ADD CONSTRAINT "operation_projects_status_check" CHECK ("operation_projects"."status" between 1 and 6);--> statement-breakpoint
ALTER TABLE "operation_projects" ADD CONSTRAINT "operation_projects_health_check" CHECK ("operation_projects"."health" in ('onTrack', 'atRisk', 'offTrack'));--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_project_updates');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_initiatives');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_initiative_projects');
