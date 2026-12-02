ALTER TABLE "pull_requests" ADD COLUMN "files_head_sha" text;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "head_sha" text;