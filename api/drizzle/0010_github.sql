CREATE TABLE "operation_github_apps" (
	"org_id" text PRIMARY KEY NOT NULL,
	"app_id" bigint NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"owner_login" text NOT NULL,
	"owner_avatar_url" text,
	"html_url" text NOT NULL,
	"secrets" text NOT NULL,
	"web_origin" text NOT NULL,
	"move_pull_requests" boolean DEFAULT true NOT NULL,
	"last_event_at" timestamp (3) with time zone,
	"created_by" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operation_github_installations" (
	"org_id" text NOT NULL,
	"installation_id" bigint NOT NULL,
	"account_login" text NOT NULL,
	"account_avatar_url" text,
	"repository_selection" text NOT NULL,
	"suspended_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_github_installations_pkey" PRIMARY KEY("org_id","installation_id")
);
--> statement-breakpoint
CREATE TABLE "operation_github_links" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"task_id" text,
	"triage_id" text,
	"kind" text NOT NULL,
	"installation_id" bigint NOT NULL,
	"repo_id" bigint NOT NULL,
	"repo_full_name" text NOT NULL,
	"number" integer NOT NULL,
	"url" text NOT NULL,
	"title" text NOT NULL,
	"state" text NOT NULL,
	"state_reason" text,
	"draft" boolean DEFAULT false NOT NULL,
	"author_login" text,
	"author_avatar_url" text,
	"branch" text,
	"review" text,
	"closes" boolean DEFAULT false NOT NULL,
	"manual" boolean DEFAULT false NOT NULL,
	"github_updated_at" timestamp (3) with time zone NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_github_links_one_record" CHECK (num_nonnulls("operation_github_links"."task_id", "operation_github_links"."triage_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "operation_github_pulls" (
	"org_id" text NOT NULL,
	"repo_id" bigint NOT NULL,
	"number" integer NOT NULL,
	"github_updated_at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "operation_github_pulls_pkey" PRIMARY KEY("org_id","repo_id","number")
);
--> statement-breakpoint
CREATE TABLE "operation_github_repos" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
	"installation_id" bigint NOT NULL,
	"repo_id" bigint NOT NULL,
	"full_name" text NOT NULL,
	"private" boolean NOT NULL,
	"import_issues" boolean DEFAULT true NOT NULL,
	"create_issues" boolean DEFAULT false NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_github_repos_org_id_key" UNIQUE("org_id","id")
);
--> statement-breakpoint
CREATE TABLE "operation_github_setups" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"web_origin" text NOT NULL,
	"created_by" text NOT NULL,
	"expires_at" timestamp (3) with time zone NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "operation_github_installations" ADD CONSTRAINT "operation_github_installations_app_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."operation_github_apps"("org_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_github_links" ADD CONSTRAINT "operation_github_links_task_fkey" FOREIGN KEY ("org_id","task_id") REFERENCES "public"."operation_tasks"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_github_links" ADD CONSTRAINT "operation_github_links_triage_fkey" FOREIGN KEY ("org_id","triage_id") REFERENCES "public"."operation_triages"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_github_pulls" ADD CONSTRAINT "operation_github_pulls_app_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."operation_github_apps"("org_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_github_repos" ADD CONSTRAINT "operation_github_repos_team_fkey" FOREIGN KEY ("org_id","team_id") REFERENCES "public"."operation_teams"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_github_repos" ADD CONSTRAINT "operation_github_repos_installation_fkey" FOREIGN KEY ("org_id","installation_id") REFERENCES "public"."operation_github_installations"("org_id","installation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "operation_github_links_issue_key" ON "operation_github_links" USING btree ("org_id","repo_id","number") WHERE "operation_github_links"."kind" = 'issue';--> statement-breakpoint
CREATE UNIQUE INDEX "operation_github_links_task_issue_key" ON "operation_github_links" USING btree ("org_id","task_id") WHERE "operation_github_links"."kind" = 'issue' and "operation_github_links"."task_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "operation_github_links_triage_issue_key" ON "operation_github_links" USING btree ("org_id","triage_id") WHERE "operation_github_links"."kind" = 'issue' and "operation_github_links"."triage_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "operation_github_links_pull_key" ON "operation_github_links" USING btree ("org_id","repo_id","number","task_id") WHERE "operation_github_links"."kind" = 'pull';--> statement-breakpoint
CREATE INDEX "operation_github_links_task_idx" ON "operation_github_links" USING btree ("org_id","task_id");--> statement-breakpoint
CREATE INDEX "operation_github_links_triage_idx" ON "operation_github_links" USING btree ("org_id","triage_id");--> statement-breakpoint
CREATE UNIQUE INDEX "operation_github_repos_repo_key" ON "operation_github_repos" USING btree ("org_id","repo_id");--> statement-breakpoint
CREATE UNIQUE INDEX "operation_github_repos_creates_key" ON "operation_github_repos" USING btree ("org_id","team_id") WHERE "operation_github_repos"."create_issues";--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_github_apps');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_github_installations');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_github_repos');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_github_links');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_github_setups');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_github_pulls');
