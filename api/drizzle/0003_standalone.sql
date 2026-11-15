CREATE TABLE "operation_orgs" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text DEFAULT 'operation' NOT NULL,
	"subdomain" text,
	"name" text,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_orgs_scope_check" CHECK (scope = 'operation')
);
--> statement-breakpoint
CREATE TABLE "operation_web_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"user_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"access_token" text NOT NULL,
	"access_expires_at" timestamp with time zone NOT NULL,
	"refresh_token" text NOT NULL,
	"name" text,
	"email" text,
	"picture" text,
	"organization" text,
	"expires_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "operation_orgs_subdomain_key" ON "operation_orgs" USING btree ("subdomain") WHERE subdomain is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "operation_web_sessions_org_token_key" ON "operation_web_sessions" USING btree ("org_id","token_hash");--> statement-breakpoint
CREATE INDEX "operation_web_sessions_org_expiry_idx" ON "operation_web_sessions" USING btree ("org_id","expires_at");--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_web_sessions');--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_orgs', 'scope');
