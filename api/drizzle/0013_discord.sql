CREATE TABLE "operation_discord_channels" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
	"connection_id" text NOT NULL,
	"channel_id" text NOT NULL,
	"channel_name" text NOT NULL,
	"events" text[] NOT NULL,
	"mention" text DEFAULT 'none' NOT NULL,
	"mention_events" text[] DEFAULT '{}' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_error" text,
	"last_sent_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_discord_channels_org_id_key" UNIQUE("org_id","id")
);
--> statement-breakpoint
CREATE TABLE "operation_discord_connections" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"guild_id" text NOT NULL,
	"guild_name" text NOT NULL,
	"guild_icon_url" text,
	"application_id" text NOT NULL,
	"public_key" text NOT NULL,
	"bot_user_id" text NOT NULL,
	"bot_username" text NOT NULL,
	"bot_token_secret_id" text NOT NULL,
	"client_secret_secret_id" text,
	"member_linking_paused" boolean DEFAULT false NOT NULL,
	"web_origin" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"status_reason" text,
	"commands_registered_at" timestamp (3) with time zone,
	"commands_version" text,
	"commands_error" text,
	"created_by" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_discord_connections_org_id_key" UNIQUE("org_id","id")
);
--> statement-breakpoint
CREATE TABLE "operation_discord_link_starts" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"user_id" text NOT NULL,
	"connection_id" text NOT NULL,
	"expires_at" timestamp (3) with time zone NOT NULL,
	"discord_user_id" text,
	"username" text,
	"display_name" text,
	"avatar_url" text,
	"result_token_hash" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operation_discord_members" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"user_id" text NOT NULL,
	"discord_user_id" text NOT NULL,
	"username" text NOT NULL,
	"display_name" text,
	"avatar_url" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operation_discord_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"record_id" text NOT NULL,
	"channel_id" text NOT NULL,
	"config_id" text NOT NULL,
	"audience" text DEFAULT 'team' NOT NULL,
	"message_id" text,
	"claimed_at" timestamp (3) with time zone,
	"last_job_id" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operation_discord_customer_channels" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"connection_id" text NOT NULL,
	"channel_id" text NOT NULL,
	"channel_name" text NOT NULL,
	"company_id" text NOT NULL,
	"team_id" text NOT NULL,
	"last_error" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_discord_customer_channels_org_id_key" UNIQUE("org_id","id")
);
--> statement-breakpoint
CREATE TABLE "operation_discord_customer_threads" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"record_id" text NOT NULL,
	"customer_channel_id" text NOT NULL,
	"channel_id" text NOT NULL,
	"reporter_id" text NOT NULL,
	"message_id" text,
	"last_job_id" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operation_discord_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"record_id" text NOT NULL,
	"connection_id" text NOT NULL,
	"guild_id" text NOT NULL,
	"channel_id" text NOT NULL,
	"discord_user_id" text NOT NULL,
	"username" text NOT NULL,
	"display_name" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "operation_github_pulls" ADD COLUMN "merged_at" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "operation_discord_channels" ADD CONSTRAINT "operation_discord_channels_team_fkey" FOREIGN KEY ("org_id","team_id") REFERENCES "public"."operation_teams"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_discord_channels" ADD CONSTRAINT "operation_discord_channels_connection_fkey" FOREIGN KEY ("org_id","connection_id") REFERENCES "public"."operation_discord_connections"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_discord_link_starts" ADD CONSTRAINT "operation_discord_link_starts_connection_fkey" FOREIGN KEY ("org_id","connection_id") REFERENCES "public"."operation_discord_connections"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_discord_messages" ADD CONSTRAINT "operation_discord_messages_config_fkey" FOREIGN KEY ("org_id","config_id") REFERENCES "public"."operation_discord_channels"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_discord_customer_channels" ADD CONSTRAINT "operation_discord_customer_channels_team_fkey" FOREIGN KEY ("org_id","team_id") REFERENCES "public"."operation_teams"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_discord_customer_channels" ADD CONSTRAINT "operation_discord_customer_channels_connection_fkey" FOREIGN KEY ("org_id","connection_id") REFERENCES "public"."operation_discord_connections"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_discord_customer_threads" ADD CONSTRAINT "operation_discord_customer_threads_channel_fkey" FOREIGN KEY ("org_id","customer_channel_id") REFERENCES "public"."operation_discord_customer_channels"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "operation_discord_channels_team_channel_key" ON "operation_discord_channels" USING btree ("org_id","team_id","channel_id");--> statement-breakpoint
CREATE INDEX "operation_discord_channels_connection_idx" ON "operation_discord_channels" USING btree ("org_id","connection_id");--> statement-breakpoint
CREATE UNIQUE INDEX "operation_discord_connections_guild_key" ON "operation_discord_connections" USING btree ("org_id","guild_id");--> statement-breakpoint
CREATE INDEX "operation_discord_connections_application_idx" ON "operation_discord_connections" USING btree ("org_id","application_id");--> statement-breakpoint
CREATE INDEX "operation_discord_link_starts_expires_idx" ON "operation_discord_link_starts" USING btree ("org_id","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "operation_discord_link_starts_result_token_key" ON "operation_discord_link_starts" USING btree ("org_id","result_token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "operation_discord_members_user_key" ON "operation_discord_members" USING btree ("org_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "operation_discord_members_discord_user_key" ON "operation_discord_members" USING btree ("org_id","discord_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "operation_discord_messages_record_channel_key" ON "operation_discord_messages" USING btree ("org_id","record_id","channel_id");--> statement-breakpoint
CREATE INDEX "operation_discord_messages_config_idx" ON "operation_discord_messages" USING btree ("org_id","config_id");--> statement-breakpoint
CREATE UNIQUE INDEX "operation_discord_customer_channels_channel_key" ON "operation_discord_customer_channels" USING btree ("org_id","channel_id");--> statement-breakpoint
CREATE INDEX "operation_discord_customer_channels_connection_idx" ON "operation_discord_customer_channels" USING btree ("org_id","connection_id");--> statement-breakpoint
CREATE INDEX "operation_discord_customer_channels_company_idx" ON "operation_discord_customer_channels" USING btree ("org_id","company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "operation_discord_customer_threads_record_key" ON "operation_discord_customer_threads" USING btree ("org_id","record_id");--> statement-breakpoint
CREATE INDEX "operation_discord_customer_threads_channel_idx" ON "operation_discord_customer_threads" USING btree ("org_id","customer_channel_id");--> statement-breakpoint
CREATE UNIQUE INDEX "operation_discord_reports_record_key" ON "operation_discord_reports" USING btree ("org_id","record_id");--> statement-breakpoint
CREATE INDEX "operation_discord_reports_user_created_idx" ON "operation_discord_reports" USING btree ("org_id","discord_user_id","created_at");--> statement-breakpoint
CREATE INDEX "operation_tasks_company_idx" ON "operation_tasks" USING btree ("org_id","company_id","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "operation_triages_company_idx" ON "operation_triages" USING btree ("org_id","company_id","updated_at" DESC NULLS LAST);--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_discord_connections');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_discord_channels');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_discord_messages');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_discord_link_starts');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_discord_members');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_discord_customer_channels');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_discord_customer_threads');
--> statement-breakpoint
SELECT core_enable_tenant_rls('operation_discord_reports');