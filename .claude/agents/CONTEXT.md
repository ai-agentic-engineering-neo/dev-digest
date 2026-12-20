# Agent context (stable) — read this first

Applies to every project subagent. It holds **workflow rules only** and does not repeat repo docs. Project
rules live in:

- root `AGENTS.md` (stack, commands map, cross-package gotchas, do-not-touch) and, for the package you touch,
  `<package>/AGENTS.md` **and** `<package>/CLAUDE.md` (Read does not expand `@AGENTS.md` imports).
- `TESTING.md` for tests; `<package>/INSIGHTS.md` for lessons (see §5).
- the **iteration brief** (`brief.md` in the run dir, path in your prompt) for run-specific facts: environment,
  plan path, rules of this iteration. Facts in the brief are authoritative; do not re-derive them.

**Read map (load only your sections; use `offset`/`limit`, §4):** all roles §1-3, §5, §7; authoring and implementing roles
(`spec-creator`, `implementation-planner`, `test-writer`, `implementer-*`, `doc-writer`) add §9; `architecture-reviewer` and
`plan-verifier` add §6 and §8 and skip §9; `researcher` skips §6, §8, §9.

## 1. Run, brief, artifacts

- Every workflow run has a **run ID**; its directory is `~/.claude/plans/<feature>/runs/<run-id>/` (outside the
  repo): `brief.md`, `env.json`, `manifest.jsonl`, `artifacts/`, `snapshots/`, `checks/`. Created by
  `scripts/agent/run.py new`.
- The task spec and acceptance criteria live in the plan file. You receive `plan#<section>` references, not copies.
  Read only the referenced sections.
- Roles that may write artifacts (architecture-reviewer, plan-verifier) write **only** to
  `<run-dir>/artifacts/<your agent_type>/<your agent_id>/` (the exact path is given to you at start). Never to the
  repo, agent configs, the approved plan/spec, or another agent's artifacts. Researcher does not write files.
- Document writers write one file each, inside the feature directory bound to the run (`run.py new --feature-dir`):
  spec-creator `<dir>/spec.md`, implementation-planner `<dir>/plan.md`. Approved documents are immutable
  (`scripts/agent/specs.py approve|verify`); the hook enforces it, not the prompt.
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

## 8. Gates (one table; a gate that cannot run is never PASS)

| Gate | When | Mechanism | Fails closed on |
|---|---|---|---|
| G0 Spec approved | before planning | `specs.py approve` (user) / `verify` | no record, sha256 mismatch |
| G1 Plan lint | after the plan is written | `plan_lint.py` | AC without task/test, bad ownership, unsupported `cmd` |
| G2 Plan approved | before any code | `specs.py approve PLAN` (user); `Arch plan review: required` → `architecture-reviewer` mode `plan` | spec changed after approval |
| G3 RED | after Wave 0 stubs + acceptance tests | `red_check.py`, then `lock_tests.py lock` | wrong reason / green / untagged |
| G4 Per task | implementer finishes | targeted typecheck + own tests only | any failure |
| G5 Per wave | after a wave | `snapshot.py` → `verify.py` (incl. `locked`) → `acceptance.py`; `architecture-reviewer` | stale state, SKIPPED/BLOCKED |
| G6 Final | before PR | `plan-verifier` once + broad regression via runner; reuse results of the same state id (`evidence.py`) | missing evidence, BLOCK verdict |
| G7 Pre-push | before push/PR | `pr-self-review` (reuses G5/G6 evidence) | one CRITICAL |

Rules: at most **2** fix/re-review rounds per gate, then stop and report to the user. A conflict between a locked test and the SPEC, or a wrong locked test, is never resolved by an agent: `NEEDS_CONTEXT`, the user decides (`lock_tests.py --relock --by-user`). Evidence is reused only for the same state id and command; BLOCK verdicts are never reused.

## 9. Token economy (canonical; roles only add their own delta, they never restate this)

Quality gates (G0-G7), security, approval and test locking are never traded for tokens. Savings come from doing less *redundant* work.

| Stage | Rule | Mechanism |
|---|---|---|
| Spec | Smallest set of ACs that makes the behaviour testable; one behaviour and one `shall` per AC; no AC restated in Goals, Edge cases or Verification (reference the id). More than 12 ACs (heuristic: ~2 ACs per task × the planner's 6-task multi-agent threshold; advisory, `--max-acs` / `SPEC_MAX_ACS`, 0 = off) or 3+ modules → propose F###-NN sub-features. Research is bounded: one pass, ≤ 3 open questions to the user, the rest are labelled assumptions. Validate before asking for approval. | `specs.py lint` + `specs.py check <dir>`: ERRORS (no AC ids, repeated id, AC missing from Verification; exit 1) must be fixed before STOP 1; WARNINGS (duplicate text, several `shall`, size) are advisory: fix or justify. Never part of `approve` |
| Plan | Tasks independent where possible; the task brief names only its own `plan#T<n>` section, Files owned, ACs and verify commands (never the whole plan). Each task's verify is targeted; the plan states the test scope (which lanes run at the gates, which tests are locked). | `plan_lint.py` (notes a task `unit` / `integration` that runs a whole lane) |
| Tests | Parametrize (`it.each`) instead of copy-paste cases; shared helpers / fixtures before a 2nd copy; no two tests on one behaviour. Write the FIRST batch (one file / the first 2-3 ACs), run `red_check.py` on it, fix the pattern, only then write the rest and lock. | `red_check.py` (warns on duplicate test names); `lock_tests.py` stays unchanged |
| Implementation | After a change run only its targeted tests + package typecheck. The full suite runs at G5/G6 through the runner, or earlier only for a wide blast radius (a contract, a shared helper, a hook / global config, 2+ packages). Never re-run on an unchanged state. | `verify.py` reuse of the same state id |
| Orchestration | A `lite` plan (or ≤ 3 files, one track) is done single-agent in the main session or by one implementer; subagents for standard plans, each with a narrow brief and a fresh context. A subagent is not spawned for a lookup the main session can do with one Grep. | planner's execution-mode criteria (a)(b)(c) |
| Context | Locate (Grep/Glob) then Read with `offset`/`limit`; do not re-read; short outputs (`--stat`, `head`, `tail -n`, exit code + failing line, not full logs); reports ≤ 250 words (§3), details by path. Before `/compact` or `/clear` write the checkpoint (`sdd-state.json`, then the `engineering-insights` wrap-up). | §3, §4, `state-resume.md` |
| Metrics | Tokens and cost per role are measured after the run, not guessed. | `workflow-retro` → `session_report.py` (tokens, share and cost per role) |
