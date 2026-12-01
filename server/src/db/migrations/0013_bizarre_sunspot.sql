ALTER TABLE "conventions" ADD COLUMN "status" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "conventions" ADD COLUMN "category" text DEFAULT 'general' NOT NULL;--> statement-breakpoint
ALTER TABLE "conventions" ADD COLUMN "start_line" integer;--> statement-breakpoint
ALTER TABLE "conventions" ADD COLUMN "end_line" integer;--> statement-breakpoint
ALTER TABLE "conventions" ADD COLUMN "evidence_sha" text;--> statement-breakpoint
ALTER TABLE "conventions" ADD COLUMN "scan_sample_count" integer;--> statement-breakpoint
ALTER TABLE "conventions" ADD COLUMN "scanned_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "conventions_ws_repo_idx" ON "conventions" USING btree ("workspace_id","repo_id");