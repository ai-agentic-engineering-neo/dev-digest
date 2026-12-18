ALTER TABLE "pr_brief" ALTER COLUMN "json" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "brief_head_sha" text;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "generated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "provider" text;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "model" text;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "tokens_in" integer;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "tokens_out" integer;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "cost_usd" double precision;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "input_fingerprint" text;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "schema_version" integer;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "generation_id" uuid;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "status" text;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "finished_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "error" text;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "attempt_provider" text;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "attempt_model" text;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "attempt_tokens_in" integer;--> statement-breakpoint
ALTER TABLE "pr_brief" ADD COLUMN "attempt_tokens_out" integer;