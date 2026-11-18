-- A team's cycles never share a day, however many members or jobs save one at once. drizzle-kit
-- can't express EXCLUDE; core creates btree_gist, which lets org_id and team_id compare with =.
ALTER TABLE "operation_cycles" ADD CONSTRAINT "operation_cycles_no_overlap" EXCLUDE USING gist ("org_id" WITH =, "team_id" WITH =, tstzrange("start_date", "end_date", '[]') WITH &&);
