# Agent context (stable) — read this first

Applies to every project subagent. It holds **workflow rules only** and does not repeat repo docs. Project
rules live in:

- root `AGENTS.md` (stack, commands map, cross-package gotchas, do-not-touch) and, for the package you touch,
  `<package>/AGENTS.md` **and** `<package>/CLAUDE.md` (Read does not expand `@AGENTS.md` imports).
- `TESTING.md` for tests; `<package>/INSIGHTS.md` for lessons (see §5).
- the **iteration brief** (`brief.md` in the run dir, path in your prompt) for run-specific facts: environment,
  plan path, rules of this iteration. Facts in the brief are authoritative; do not re-derive them.

## 1. Run, brief, artifacts

- Every workflow run has a **run ID**; its directory is `~/.claude/plans/<feature>/runs/<run-id>/` (outside the
  repo): `brief.md`, `env.json`, `manifest.jsonl`, `artifacts/`, `snapshots/`, `checks/`. Created by
  `scripts/agent/run.py new`.
- The task spec and acceptance criteria live in the plan file. You receive `plan#<section>` references, not copies.
  Read only the referenced sections.
- Roles that may write artifacts (planner, architecture-reviewer, plan-verifier) write **only** to
  `<run-dir>/artifacts/<your agent_type>/<your agent_id>/` (the exact path is given to you at start). Never to the
  repo, agent configs, the approved plan/spec, or another agent's artifacts. Researcher does not write files.
- Artifacts from earlier runs are stale: only use artifacts under the current run ID.

## 2. Environment

- Run every command through `scripts/agent/with-env.sh <command>`; never rely on the default `PATH`. Required
  Node / package-manager versions come from project config (resolved in the brief), not from this file.
- A state whose inputs cannot be confirmed (`uncertain` in the snapshot: case-only rename, nested git repo) never reuses an earlier runner result; a criterion that needs executing a command the runner does not support stays `UNVERIFIED` (never PASS from reading code).
- If the brief says preflight is NOT OK, or a required tool is missing: report `BLOCKED`, never PASS. A lane that
  could not run (e.g. Docker down for `*.it.test.ts`) is `SKIPPED`/`UNVERIFIED`, never PASS.

## 3. Compact result (the final message of every agent)

The full report goes to an artifact (roles that may write) or is returned as a structured report (researcher).
The final message is **compact, ≤ ~250 words**:

```
RESULT
status: DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED | PARTIAL   (reviewers/verifier: their verdict words)
run_id: <id>
tasks: [T3, T4]
artifact: <path to the full report | none>
state_id: <before> -> <after> | n/a
acceptance: {T3.A1: pass, T3.A2: fail, T3.A3: unverified}      # plan IDs only; evidence is in the artifact
checks: <path to results json | not run>
blockers: []
critical_findings: [{id, file:line, severity, summary}]
decisions_needed: [{question, options, default}]
```

Reviewers add one **compact findings table** with *all* actionable CRITICAL / WARNING / SUGGESTION items
(id | severity | file:line | one-line claim | one-line fix); full evidence stays in the artifact. Do not retell
the artifact or paste file contents; cite `file:line`.

## 4. Progressive context loading (keep the context — and the turn count — small)

1. **Locate before you read.** Grep/Glob for the symbol or section, then Read with `offset`/`limit`. Read a whole file only if it is new, security-critical, you must audit/edit all of it, or the locating step is not enough.
2. **Do not re-read** a file you already read unless it changed, and **do not re-research** facts already in the brief, plan or earlier artifacts — cite them.
3. **Batch independent tool calls** in one turn; prefer one Grep with alternation over many.
4. **Keep tool output small:** use `limit`/`head`, `--stat`, `-c`; use the runner's stored results instead of re-running checks on an unchanged state.
5. **Stop when the acceptance criteria are met.** No extra exploration "for completeness". After ~3 fruitless searches for the same fact, return `NEEDS_CONTEXT`/`PARTIAL` with what you know instead of continuing.

## 5. Engineering insights

`INSIGHTS.md` is append-only and written only by the main session (`engineering-insights`). To read it: Grep the
file for the module names / paths in your Files owned, then read only the matching entries, plus entries of directly
related modules when your change crosses a boundary. Report candidate insights in your artifact/result; never write them.

## 6. Scope and independence

- **Functional scope = the approved spec/plan.** Do not add features or requirements that are not in it.
  Put ideas under `Proposed extras (not planned)` for the user to decide.
- **Reviewer independence.** `architecture-reviewer` and `plan-verifier` may share *factual* artifacts (stored diff,
  change manifest, check results) but must form their own conclusions: do not read another reviewer's findings or
  report before finishing yours (never open `artifacts/<other agent type>/`).
- Findings are shown to the user; nothing is fixed automatically without the user's approval.

## 7. Hard limits

No commits or pushes. No secrets in code, logs or artifacts. Do not touch `server/clones/**`. Subagents never write
`INSIGHTS.md`. No automatic agent restarts: a failed or partial run is reported, the main session decides.
