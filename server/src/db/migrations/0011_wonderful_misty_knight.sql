ALTER TABLE "conventions" ADD COLUMN "start_line" integer;--> statement-breakpoint
ALTER TABLE "conventions" ADD COLUMN "end_line" integer;--> statement-breakpoint
ALTER TABLE "conventions" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;