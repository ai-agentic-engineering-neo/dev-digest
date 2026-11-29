CREATE INDEX "pr_commits_pr_idx" ON "pr_commits" USING btree ("pr_id");--> statement-breakpoint
CREATE INDEX "pr_files_pr_idx" ON "pr_files" USING btree ("pr_id");--> statement-breakpoint
CREATE INDEX "findings_review_severity_idx" ON "findings" USING btree ("review_id","severity");--> statement-breakpoint
CREATE INDEX "reviews_pr_kind_created_idx" ON "reviews" USING btree ("pr_id","kind","created_at");--> statement-breakpoint
CREATE INDEX "agent_runs_pr_ran_idx" ON "agent_runs" USING btree ("pr_id","ran_at");--> statement-breakpoint
CREATE INDEX "agent_runs_running_pr_idx" ON "agent_runs" USING btree ("pr_id") WHERE "agent_runs"."status" = 'running';