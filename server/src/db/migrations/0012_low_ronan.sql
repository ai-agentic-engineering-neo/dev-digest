-- Duplicate skill names would break "skills_ws_name_uq": the oldest skill keeps the
-- name, each later one gets the first free "-2", "-3", ... suffix (80 chars at most).
DO $$
DECLARE
	dup record;
	n integer;
	candidate text;
BEGIN
	FOR dup IN
		SELECT "id", "workspace_id", "name" FROM (
			SELECT "id", "workspace_id", "name", "created_at",
				row_number() OVER (PARTITION BY "workspace_id", "name" ORDER BY "created_at", "id") AS rn
			FROM "skills"
		) ranked
		WHERE rn > 1
		ORDER BY "workspace_id", "name", "created_at", "id"
	LOOP
		n := 2;
		LOOP
			candidate := left(dup."name", 80 - length('-' || n)) || '-' || n;
			EXIT WHEN NOT EXISTS (
				SELECT 1 FROM "skills" WHERE "workspace_id" = dup."workspace_id" AND "name" = candidate
			);
			n := n + 1;
		END LOOP;
		UPDATE "skills" SET "name" = candidate WHERE "id" = dup."id";
	END LOOP;
END $$;--> statement-breakpoint
DROP INDEX "skills_workspace_idx";--> statement-breakpoint
CREATE INDEX "findings_review_idx" ON "findings" USING btree ("review_id");--> statement-breakpoint
CREATE INDEX "reviews_run_idx" ON "reviews" USING btree ("run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "skills_ws_name_uq" ON "skills" USING btree ("workspace_id","name");--> statement-breakpoint
CREATE INDEX "agent_runs_agent_ran_at_idx" ON "agent_runs" USING btree ("agent_id","ran_at");--> statement-breakpoint
CREATE INDEX "agent_runs_workspace_ran_at_idx" ON "agent_runs" USING btree ("workspace_id","ran_at");