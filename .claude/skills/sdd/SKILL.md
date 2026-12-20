---
name: sdd
description: "Runs the full Spec Driven Development pipeline for one feature from a spec, a feature idea, extra requirements and/or design screenshots: spec (create or check coverage) -> plan -> RED acceptance tests (locked) -> GREEN implementation by waves -> final gate (architecture-reviewer + plan-verifier) -> bounded fix loop -> docs, insights, pr-self-review. Three mandatory user stops (spec, plan, fix selection) plus a conditional one after RED. Resumable. Use when the user types /sdd or asks to run the SDD workflow on a spec."
argument-hint: "<spec-path | feature-dir | \"feature idea\"> [--prompt \"extra requirements\"] [--designs <png...|dir>] [--resume <run-id>]"
---

# /sdd — Spec Driven Development orchestrator

You are the **main session**: you drive the chain, subagents cannot start subagents. This file is the map;
details are loaded only when the phase needs them:

| File | Read when |
|---|---|
| [references/commands.md](references/commands.md) | before the first script call of any phase (exact invocations, exit codes) |
| [references/coverage.md](references/coverage.md) | phase 1 (spec exists, or designs / `--prompt` are given) |
| [references/waves.md](references/waves.md) | phase 4–5 (parallel implementers, wave failure limit) |
| [references/fix-loop.md](references/fix-loop.md) | phase 7 |
| [references/state-resume.md](references/state-resume.md) | phase 0 and every phase transition; `--resume` |
| [assets/triage-table.md](assets/triage-table.md) | phase 7 output format |
| [assets/brief-extra.md](assets/brief-extra.md) | phase 0 (what goes into `brief.md`) |

Stable agent rules live in `.claude/agents/CONTEXT.md` (gates G0–G7, compact results, reviewer independence). Do not
restate them; obey them. Reply to the user in Ukrainian; code, paths, identifiers stay English.

## Inputs

- `$ARGUMENTS` positional: an existing spec file or feature dir (`specs/<slug>`, `<pkg>/specs/<slug>`), or free
  text (a feature idea → no spec yet).
- `--prompt "…"`: extra requirements. They go into `brief.md` only (an approved SPEC is immutable).
- `--designs`: screenshot files or a dir. Absolute paths, passed to spec-creator and used in the coverage check.
- `--resume <run-id>`: continue an interrupted run → read `state-resume.md` first, skip phase 0 creation.

## Phases and stops

```
0 Intake → 1 Spec ─■STOP 1 (approve spec)→ 2 Research? → 3 Plan ─■STOP 2 (approve plan)→
4 RED+lock ─■STOP 3a (only if red suspicious)→ 5 GREEN waves → 6 Final gate → 7 Fix loop ─■STOP 3 (choose fixes)→ 8 Finish
```

Token economy (single-agent for `lite` plans, narrow task briefs, targeted checks, checkpoint before `/compact`): `.claude/agents/CONTEXT.md` §9.

Each phase end: write state (`state-resume.md`), then continue automatically **unless** a stop, a red check, a guard
denial or a contradiction occurs. A stop means: show the artifact path + a ≤10-line summary and wait.

### 0 Intake
1. Preflight (first start only; later phases legitimately have an approved SPEC/PLAN in the tree): `git status` must be clean on the working branch (else ask); `envcheck` via `run.py new` (NOT OK → report
   BLOCKED, stop). Read root `AGENTS.md`, then each touched package's `AGENTS.md` **and** `CLAUDE.md`; grep package
   `INSIGHTS.md` for task keywords only.
2. Resolve the feature dir (existing spec → its dir; idea → `specs.py next`). Create the run bound to it. Write
   `brief.md` extras from `assets/brief-extra.md` (prompt verbatim, design paths, input kind).
3. Write the first state file.

### 1 Spec
- **No spec:** run `spec-creator` (prompt: goal, packages, absolute design paths, feature dir, brief path). Background
  subagents may lack `AskUserQuestion` → relay its questions to the user.
- **Spec exists:** `specs.py lint`; then the **coverage check** (`coverage.md`) of every design and every `--prompt`
  requirement against the spec's ACs. Gaps ⇒ list them. Draft spec → `spec-creator` extends it; approved spec →
  amendment = a new superseding spec the user approves; never edit an approved spec.
- **Validate before STOP 1:** `specs.py lint` and `specs.py check <dir>`: no errors; each advisory warning fixed or justified in one line; > 12 ACs → offer F###-NN sub-features first.
- **STOP 1:** the user approves → `specs.py approve <SPEC> --by-user`. G0.

### 2 Research (conditional)
Only if the spec or planner has open factual questions about the repo or external APIs → `researcher`, result to the planner.

### 3 Plan
`implementation-planner` (prompt: feature dir, brief path) → `plan_lint.py` until exit 0 (≤2 re-asks, then report) →
if the plan says `Arch plan review: required` run `architecture-reviewer` mode `plan` (≤2 rounds).
**STOP 2 (always, also for lite plans):** show plan summary, task/wave table, locked tests list; user approves →
`specs.py approve <PLAN> --by-user`. G2.

### 4 RED + lock
Wave 0 (contracts in both `vendor/shared` copies, stubs `NOT_IMPLEMENTED`) via implementer(s) → `test-writer` mode
acceptance → `red_check.py` (fix until exit 0, ≤2 attempts) → `lock_tests.py lock`. G3.
**STOP 3a — conditional**, only if any of: `--allow-green` was used; red_check needed more than one attempt for the same
test; a spec AC has a single test with no behavioural assertion; test count < AC count; a test was rewritten after its
first red. Show the AC→test table with the red reason of each; user confirms or asks for changes (`--relock --by-user`).

### 5 GREEN by waves
Follow `waves.md`: non-overlapping Files owned, one wave at a time, `snapshot → verify → acceptance` after each wave
(G5), same-failure-twice ⇒ stop. Register every agent with `run.py register`.

### 6 Final gate
`snapshot take --label final` → `verify run --label final --no-reuse` (full: **no `--base`**, else results are not
recorded under `final` and acceptance is SKIPPED) + `verify run --label final --checks contracts --no-reuse` →
`acceptance run` for all sections → store `specs.py verify` output of SPEC and PLAN plus the state id in
`<run-dir>/checks/approval.txt` (plan-verifier has no shell; without it G.approval is UNVERIFIED) → then **in
parallel** `architecture-reviewer` (mode diff) and `plan-verifier` on that one state id, each told not to read the
other's artifacts. Record the arch verdict with `evidence.py record-arch`. G6.

**Report location.** The main session saves the final plan-verifier report (it has no Write) as
`<feature-dir>/verification-report.md` next to `spec.md`/`plan.md`, with the state id / commit SHA it describes
in the header, and lists it in the final report. Commit it only when the user asks.

### 7 Fix loop
Follow `fix-loop.md`: triage table → **STOP 3** (user picks) → fix tasks → incremental re-verify and re-review. Limit:
2 rounds + one user-granted escalation.

### 8 Finish
`doc-writer` (Files owned from the plan) → `engineering-insights` wrap-up (main session only) → `pr-self-review`.
Report: spec/plan paths, run id, final state id, verdicts, deferred findings. **Never commit or push** unless asked.

## Hard rules
- Write `sdd-state.json` after every phase and wave **before** continuing: it is the only thing that survives `/compact`, `/clear` and a crash.
- Agents write only what their hook allows; a guard denial is a stop, not something to work around.
- SKIPPED / BLOCKED_ENV / stale evidence is never PASS. Reuse evidence only for the same state id.
- Locked tests, approved SPEC/PLAN change only with explicit user approval (`--by-user`).
- Nothing outside the approved spec/plan is built; ideas → "Proposed extras (not planned)" in the report.
