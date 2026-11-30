ALTER TABLE "skills" ADD COLUMN "safety" jsonb;--> statement-breakpoint
ALTER TABLE "conventions" ADD COLUMN "details" jsonb;--> statement-breakpoint
ALTER TABLE "conventions" ADD COLUMN "rejected_at" timestamp with time zone;