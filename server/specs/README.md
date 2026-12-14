# server/specs

One file per feature or task brief: goal, scope, acceptance criteria, and
decisions. Name them `NN-short-name.md`. Link from here, not from CLAUDE.md,
so specs load only when relevant.

## Index
- [01 — Run Cost Badge](01-run-cost-badge.md): persist per-run cost, show it in the PR list, timeline, trace drawer and verdict banner.
- [02 — Skills](02-skills.md): reusable skills attached to agents, import preview, prompt injection, trace token accounting, Test Quality Reviewer.
- [03 — Conventions Extractor](03-conventions.md): scan a repo for house conventions, ground each in code, accept/edit, build one skill; API Contract Reviewer agent + skills.
- [04 — Intent Layer](04-intent-layer.md): derive a PR's intent from GitHub sources, feed it to review agents, show the Intent card with risk areas.
- [05 — Smart Diff](05-smart-diff.md): group a PR's files by review role, show current findings inside the diff, toggle back to the original order.
- [06 — MCP support](06-mcp-support.md): run lookup by id, PR lookup by number, safe run starts.
- [07 — Blast radius](07-blast-radius.md): a PR's changed symbols, their callers and affected endpoints and crons, on the Overview tab and in MCP.
- [SPEC-2026-12-03-project-context — Project Context (cross-module)](../../specs/2026-12-03-project-context.md): context-docs module, attachment tables, prompt injection and trace.
- [SPEC-2026-12-03-onboarding-tour — Onboarding Tour (cross-module)](../../specs/2026-12-03-onboarding-tour.md): onboarding module, hybrid generation over the repo-intel facade, skeleton fallback, stored tour and staleness.
- [SPEC-2026-12-04-pr-brief — PR Brief (cross-module)](../../specs/2026-12-04-pr-brief.md): brief module, GET/POST /pulls/:id/brief, one `risk_brief` call with input budget and no patches, output path/line validation, pr_brief cache with SHA.
- [SPEC-2026-12-09-eval-pipeline — Eval Pipeline (cross-module)](../../specs/2026-12-09-eval-pipeline.md): eval module, evolved eval_cases/eval_runs + eval_run_results, finding → case preview, frozen run snapshot, pure scoring, compare/dashboard routes, verify:l06.
- [SPEC-2026-12-09-eval-promote-run — Promote a run's system prompt (cross-module)](../../specs/2026-12-09-eval-promote-run.md): POST /eval-runs/:id/promote, prompt from the frozen snapshot only, expected_agent_version guard (409 agent_changed / already_current), version bump via the agents module.
- [SPEC-2026-12-09-skill-evals — Skill Evals (cross-module)](../../specs/2026-12-09-skill-evals.md): skill-owned eval cases and datasets, skill eval runs on a frozen host agent + one skill, import preview/import/export routes, skill runs excluded from agent views, shared match test vectors.
- [SPEC-2026-12-14-agent-ci-export — Export review agent to CI (cross-module)](../../specs/2026-12-14-agent-ci-export.md): new `ci` module (file generators, runner bundle, `devdigest/ci` branch + PR, update per installation), GitHub run/artifact ingest with `CiResultArtifact` validation and idempotency, `ci_runs` + `agent_runs (source='ci')`.
- [SPEC-2026-12-14-multi-agent-review — Multi-Agent Review (cross-module)](../../specs/2026-12-14-multi-agent-review.md): `agentIds` on POST /pulls/:id/review, multi_agent_runs link, concurrent executor (cap 4), GET /multi-agent-runs/:id and /pulls/:id/multi-agent-runs, estimates, finding groups and disagreements computed on read, structured grounding gate in run_traces.
