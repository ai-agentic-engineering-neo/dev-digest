CREATE TABLE "eval_skill_datasets" (
	"skill_id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"version" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "eval_cases" ALTER COLUMN "agent_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ALTER COLUMN "agent_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "skill_id" uuid;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "owner_kind" text DEFAULT 'agent' NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "skill_id" uuid;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "host_agent_id" uuid;--> statement-breakpoint
ALTER TABLE "eval_skill_datasets" ADD CONSTRAINT "eval_skill_datasets_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_skill_datasets" ADD CONSTRAINT "eval_skill_datasets_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD CONSTRAINT "eval_cases_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_host_agent_id_agents_id_fk" FOREIGN KEY ("host_agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "eval_cases_skill_name_uq" ON "eval_cases" USING btree ("skill_id","name");--> statement-breakpoint
CREATE INDEX "eval_cases_skill_status_idx" ON "eval_cases" USING btree ("skill_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "eval_runs_one_running_skill_uq" ON "eval_runs" USING btree ("skill_id") WHERE "eval_runs"."status" = 'running';--> statement-breakpoint
CREATE INDEX "eval_runs_skill_started_idx" ON "eval_runs" USING btree ("skill_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "eval_runs_host_agent_idx" ON "eval_runs" USING btree ("host_agent_id");--> statement-breakpoint
ALTER TABLE "eval_cases" ADD CONSTRAINT "eval_cases_owner_ck" CHECK (("eval_cases"."owner_kind" = 'agent' AND "eval_cases"."agent_id" IS NOT NULL AND "eval_cases"."skill_id" IS NULL) OR ("eval_cases"."owner_kind" = 'skill' AND "eval_cases"."skill_id" IS NOT NULL AND "eval_cases"."agent_id" IS NULL));--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_owner_ck" CHECK (("eval_runs"."owner_kind" = 'agent' AND "eval_runs"."agent_id" IS NOT NULL AND "eval_runs"."skill_id" IS NULL AND "eval_runs"."host_agent_id" IS NULL) OR ("eval_runs"."owner_kind" = 'skill' AND "eval_runs"."skill_id" IS NOT NULL AND "eval_runs"."agent_id" IS NULL));