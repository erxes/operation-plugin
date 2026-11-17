-- Nothing reads or writes these since history and notes moved to core's timelines and
-- standalone Operation moved to its own branch. No CASCADE: a dependent object stops the drop.
DROP TABLE "operation_activities";--> statement-breakpoint
DROP TABLE "operation_notes";--> statement-breakpoint
DROP TABLE "operation_orgs";--> statement-breakpoint
DROP TABLE "operation_web_sessions";
