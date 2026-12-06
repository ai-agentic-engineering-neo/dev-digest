# Workflow retro ledger

One row per pipeline run, appended by the `workflow-retro` skill
(`.claude/skills/workflow-retro/`). Tokens are fresh input + cache write +
cache read + output, for the main session and every subagent (deep mode).

| Date | Feature | Session | Tokens | Cache read | Cost | Duration | Agents (peak concurrency) | Top-3 actions |
|---|---|---|---|---|---|---|---|---|
| 2026-12-06 | m5-project-context-folder (/run-plan, concurrency=2) | `789eef0c` | 15.48M | 14.41M (94%) | n/a | 18m18s | 13 (3) | 1) server lane as one implementer = 6.10M tokens (40%), peak ctx 156.6k, 63 tool calls: have the implementation-planner split a lane over ~4 steps into two calls (S7-S10, S11-S14) in the plan's Execution; 2) main session 2.92M (19%), startup 56.3k: plan-verifier and reviewers return full matrices and dismissed lists — in .claude/agents/plan-verifier.md return counts for closed rows and only open rows in full on the first run too; 3) three one-test cover/fix test-writer calls cost 384k at ~22k startup each for 3-8 tool calls, and the plan file was read by 5 agents (67.3k): batch verifier gaps into one test-writer call per run, and let tdd runs see all failures (scripts/check.sh --bail=1 showed only the first) |
