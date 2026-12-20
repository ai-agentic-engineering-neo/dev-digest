CREATE TABLE "multi_agent_run_agents" (
	"multi_agent_run_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"run_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"agent_name" text NOT NULL,
	CONSTRAINT "multi_agent_run_agents_multi_agent_run_id_position_pk" PRIMARY KEY("multi_agent_run_id","position")
);
--> statement-breakpoint
ALTER TABLE "multi_agent_run_agents" ADD CONSTRAINT "multi_agent_run_agents_multi_agent_run_id_multi_agent_runs_id_fk" FOREIGN KEY ("multi_agent_run_id") REFERENCES "public"."multi_agent_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "multi_agent_run_agents_run_idx" ON "multi_agent_run_agents" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "multi_agent_runs_pr_ran_idx" ON "multi_agent_runs" USING btree ("pr_id","ran_at" DESC NULLS LAST);