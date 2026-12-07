-- Intent Layer: rename intent→summary and add new columns to pr_intent (REQ-2, REQ-4)
-- RENAME preserves existing row data (seed/test data). All new columns are nullable.
ALTER TABLE "pr_intent" RENAME COLUMN "intent" TO "summary";--> statement-breakpoint
ALTER TABLE "pr_intent" ADD COLUMN "in_scope_paths" jsonb;--> statement-breakpoint
ALTER TABLE "pr_intent" ADD COLUMN "out_of_scope_paths" jsonb;--> statement-breakpoint
ALTER TABLE "pr_intent" ADD COLUMN "change_type" text;--> statement-breakpoint
ALTER TABLE "pr_intent" ADD COLUMN "acceptance_criteria" jsonb;--> statement-breakpoint
ALTER TABLE "pr_intent" ADD COLUMN "confidence" text;--> statement-breakpoint
ALTER TABLE "pr_intent" ADD COLUMN "confidence_reasoning" text;--> statement-breakpoint
ALTER TABLE "pr_intent" ADD COLUMN "sparse" boolean;--> statement-breakpoint
ALTER TABLE "pr_intent" ADD COLUMN "model" text;--> statement-breakpoint
ALTER TABLE "pr_intent" ADD COLUMN "tokens_in" integer;--> statement-breakpoint
ALTER TABLE "pr_intent" ADD COLUMN "tokens_out" integer;--> statement-breakpoint
ALTER TABLE "pr_intent" ADD COLUMN "cost_usd" double precision;--> statement-breakpoint
ALTER TABLE "pr_intent" ADD COLUMN "extracted_at" timestamp with time zone;
