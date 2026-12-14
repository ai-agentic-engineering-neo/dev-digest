CREATE TABLE "multi_agent_run_agents" (
	"multi_agent_run_id" uuid NOT NULL,
	"agent_run_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"agent_id" uuid,
	"agent_name" text NOT NULL,
	CONSTRAINT "multi_agent_run_agents_multi_agent_run_id_agent_run_id_pk" PRIMARY KEY("multi_agent_run_id","agent_run_id"),
	CONSTRAINT "multi_agent_run_agents_position_unq" UNIQUE("multi_agent_run_id","position")
);
--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "finished_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "multi_agent_runs" ADD COLUMN "diff_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "multi_agent_run_agents" ADD CONSTRAINT "multi_agent_run_agents_multi_agent_run_id_multi_agent_runs_id_fk" FOREIGN KEY ("multi_agent_run_id") REFERENCES "public"."multi_agent_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "multi_agent_run_agents" ADD CONSTRAINT "multi_agent_run_agents_agent_run_id_agent_runs_id_fk" FOREIGN KEY ("agent_run_id") REFERENCES "public"."agent_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "multi_agent_run_agents" ADD CONSTRAINT "multi_agent_run_agents_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "multi_agent_run_agents_agent_run_idx" ON "multi_agent_run_agents" USING btree ("agent_run_id");--> statement-breakpoint
CREATE INDEX "multi_agent_runs_pr_ran_at_idx" ON "multi_agent_runs" USING btree ("pr_id","ran_at");