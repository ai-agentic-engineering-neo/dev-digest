DROP INDEX "repos_ws_fullname_uq";--> statement-breakpoint
ALTER TABLE "repos" ADD COLUMN "base_url" text DEFAULT 'https://github.com' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "repos_ws_fullname_uq" ON "repos" USING btree ("workspace_id","base_url","full_name");