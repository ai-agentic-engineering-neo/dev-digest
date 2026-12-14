# specs

Only specs that touch **several modules** (for example client + server + mcp) live here.
A spec for a single module belongs in that module's `specs/` folder (`client/specs`,
`server/specs`, `reviewer-core/specs`, `mcp/specs`).

Specs are written by the `spec-creator` agent ([`.claude/agents/spec-creator.md`](../.claude/agents/spec-creator.md)),
which also holds the template and the EARS rules.

## Conventions
- File: `YYYY-MM-DD-short-name.md`, flat (no subfolders).
- First lines: `Spec ID: SPEC-YYYY-MM-DD-short-name`, `Status: draft | approved | implemented`, `Supersedes:`, `Modules:`.
- A spec is `approved` only after the user's explicit approval. An old spec is never rewritten:
  a new one says what it supersedes and the old one gets `Status: superseded by SPEC-…`.
- Each affected package's `specs/README.md` also links to the cross-module spec.

## Index
- [SPEC-2026-12-03-project-context — Project Context](2026-12-03-project-context.md): attach repo markdown docs to agents and skills per repo, token counts at selection time, untrusted injection into reviews, full text in the run trace.
- [SPEC-2026-12-03-onboarding-tour — Onboarding Tour](2026-12-03-onboarding-tour.md): per-repo tour (architecture, critical paths, run locally, reading path, first tasks), hybrid repo-intel + LLM generation, honest skeleton fallback, stale by sha, deep link and Markdown share.
- [SPEC-2026-12-04-pr-brief — PR Brief](2026-12-04-pr-brief.md): one-call model brief on the Overview tab (summary, Brief risks, Review focus) over precomputed facts with no diff code, path and line validation, SHA-tied cache with stale flag, navigation to Files changed.
- [SPEC-2026-12-09-eval-pipeline — Eval Pipeline](2026-12-09-eval-pipeline.md): regression suite for review agents; cases from accepted/dismissed findings or the Case Editor, runs on a frozen snapshot of cases and config, mechanical file+line scoring (recall, precision, grounding pass rate) with no LLM, history, compare, trends, AgentEditor Evals tab and Eval Dashboard.
- [SPEC-2026-12-09-eval-promote-run — Promote a run's system prompt](2026-12-09-eval-promote-run.md): "Promote vX" in the Compare modal writes a finished run's frozen system prompt to the agent as a new version (rollback allowed), server endpoint with version guard, confirm dialog, toast with Run eval and Copy prompt; DB only, docs not synced.
- [SPEC-2026-12-09-skill-evals — Skill Evals](2026-12-09-skill-evals.md): real body for product skill `test-skill`, four shared `*.case.json` cases in `evals/skills/test-skill/` (mechanical file+line checks, judge only for semantic practices), green → broken (R3 removed) → restored demo at n=5, and the in-app skill Evals tab with skill-owned cases, host-agent runs, import/export and recent runs.
- [SPEC-2026-12-14-agent-ci-export — Export review agent to CI (GitHub Actions)](2026-12-14-agent-ci-export.md): "Add to CI" wizard (Target → Preview → Configure → Install) generating 6 files with a SHA-pinned, least-privilege workflow running the unchanged agent-runner; install via `devdigest/ci` branch + PR or zip; agent CI tab with per-agent "Fail CI on"; CI Runs page with pull-based ingest of `devdigest-result.json` via the GitHub API into `ci_runs` and `agent_runs (source='ci')`.
- [SPEC-2026-12-14-multi-agent-review — Multi-Agent Review](2026-12-14-multi-agent-review.md): "Pick agents to run" picker on the PR page and Configure run page with estimates, multi_agent_runs grouping over POST /pulls/:id/review {agentIds}, truly parallel executor (cap 4) with per-agent failure isolation, live Columns / Tabs results, deterministic finding grouping with preserved attribution (results page and PR Findings tab), "Where agents disagree", grounding-gate section in the trace.
