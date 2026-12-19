-- Projects have their own statuses since 0015 (paused is 6), so core's customer filter reads
-- them as the project pickers show them: Backlog, Planned, In progress, Paused, Completed,
-- Cancelled. Same columns and types, so the view is replaced in place and keeps its grant.

CREATE OR REPLACE VIEW "operation_customer_projects" AS
SELECT
  p."org_id",
  p."customer_id" AS "record_id",
  CASE p."status"
    WHEN 1 THEN 'In progress'
    WHEN 2 THEN 'Planned'
    WHEN 3 THEN 'Backlog'
    WHEN 4 THEN 'Completed'
    WHEN 5 THEN 'Cancelled'
    WHEN 6 THEN 'Paused'
  END AS "status",
  CASE p."priority"
    WHEN 0 THEN 'No priority'
    WHEN 1 THEN 'Urgent'
    WHEN 2 THEN 'High'
    WHEN 3 THEN 'Medium'
    WHEN 4 THEN 'Low'
  END AS "priority",
  p."lead_id" AS "lead",
  p."created_at",
  p."target_date"
FROM "operation_projects" p
WHERE p."customer_id" IS NOT NULL;
