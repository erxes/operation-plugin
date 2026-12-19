ALTER TABLE "operation_triages" ADD COLUMN "duplicate_of_id" text;--> statement-breakpoint
ALTER TABLE "operation_triages" ADD COLUMN "snoozed_until" timestamp (3) with time zone;