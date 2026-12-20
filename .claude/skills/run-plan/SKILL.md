---
name: run-plan
description: "Runs an ALREADY APPROVED spec + plan to the end, fully autonomously and cheaply: RED acceptance tests (locked) -> GREEN implementation (single agent or parallel waves) -> final gate (architecture-reviewer + plan-verifier, both on Sonnet) -> bounded autonomous fix loop -> docs, insights, pr-self-review. Never runs spec-creator or implementation-planner (run those manually first). Use when the user types /run-plan <feature-dir> [mode:single|multi] [max-fix:N] or asks to implement an approved plan."
argument-hint: "<feature-dir | plan.md path> [mode:single|multi] [max-fix:2] [--resume <run-id>]"
---

# /run-plan — implement an approved plan, no human stops

You are the **main session**: you drive the chain, subagents cannot start subagents. Spec and plan are written and
approved **by hand beforehand** (`spec-creator`, `implementation-planner`); this skill never starts them.
Reply to the user in Ukrainian; code, paths, identifiers stay English. Agent rules: `.claude/agents/CONTEXT.md`.

Shared details are reused from `/sdd` (do not copy them here), read only when the phase needs them:
[commands](../sdd/references/commands.md) (before the first script call) · [waves](../sdd/references/waves.md)
(phase 1–2) · [state-resume](../sdd/references/state-resume.md) (phase 0, every transition, `--resume`) ·
[triage table](../sdd/assets/triage-table.md) (phase 4 report format).

Token economy: `.claude/agents/CONTEXT.md` §9 (a `lite` plan → `mode:single`; narrow task briefs; targeted checks between gates).

## Inputs
- positional: feature dir (`specs/<slug>`, `<pkg>/specs/<slug>`) or its `plan.md`.
- `mode:single` — tasks run one at a time, one fresh implementer per task, in plan order (cheapest; small features).
  `mode:multi` — parallel waves by the plan's DAG / non-overlapping `Files owned`. Default = the plan's own decision
  (single-agent vs multi-agent); the argument overrides it.
- `max-fix:N` — fix rounds after the final gate. Default 2. No extra rounds are ever granted.

## Phases
```
0 Preflight → 1 RED+lock → 2 GREEN → 3 Final gate → 4 Fix loop (≤ max-fix, autonomous) → 5 Finish
```
No approval stops. After each phase write `sdd-state.json` (state-resume.md), then continue. Stop only on the
**hard stops** below.

### 0 Preflight (fail closed)
1. `git status` clean on a working branch; `run.py new` (env NOT OK → BLOCKED). Read root `AGENTS.md`, each touched
   package's `AGENTS.md` + `CLAUDE.md`; grep package `INSIGHTS.md` for task keywords only.
2. `specs.py verify` of SPEC **and** PLAN must exit 0 (approved + intact), `plan_lint.py` exit 0. Otherwise → BLOCKED
   with the exact manual command to run (`spec-creator` / `implementation-planner` + `specs.py approve --by-user`).
   Never approve anything yourself.
3. Read PLAN: tasks, waves, tracks, `Files owned`, locked-tests list, `Arch plan review` flag. Resolve `mode`.

### 1 RED + lock (tests stay — they are the point of the pipeline)
Wave 0 (contracts in both `vendor/shared` copies, stubs `NOT_IMPLEMENTED`) via implementer(s) → `test-writer` mode
acceptance → `red_check.py` (≤2 fix attempts) → `lock_tests.py lock`. Suspicious RED (`--allow-green`, >1 attempt for
one test, an AC with no behavioural assertion, tests < ACs) is **not** a stop here: record it in the report as a
risk and let plan-verifier judge it.

### 2 GREEN
`single`: tasks sequentially. `multi`: [waves.md](../sdd/references/waves.md). Either way: `snapshot → verify →
acceptance` after each wave/task, register every agent with `run.py register`. Failures follow the waves.md rules.

### 3 Final gate
Exactly as `/sdd` phase 6: `snapshot take --label final` → `verify run --label final --no-reuse` (no `--base`) +
`--checks contracts` → `acceptance run` → `checks/approval.txt` → **in parallel** `architecture-reviewer` (diff) and
`plan-verifier` on that state id, independent of each other. `evidence.py record-arch`.
Save the final plan-verifier report as `<feature-dir>/verification-report.md` (next to spec/plan, state id / SHA in
the header); no commit unless the user asks.

### 4 Fix loop (autonomous, bounded by `max-fix`)
Triage into the table format, then decide **without asking**:
- FIX: every CRITICAL, plan-verifier `FAIL`/`UNVERIFIED` on an AC/task, and `PARTIAL` on an AC.
- DEFER: other WARNINGs → report. BACKLOG: SUGGESTIONs. SKIP: legacy. ESCALATE = hard stop (needs SPEC/PLAN/locked-test change).

Fix tasks (fresh implementer per cluster, Files owned = finding files + their unit tests, locked tests read-only) →
`snapshot --label fix<R>` → `verify --base` → `acceptance` (touched sections) → `lock_tests.py verify` → incremental
re-review of **only** the changed findings/files by the reviewer(s) whose findings were fixed.
Exit: no open CRITICAL. After `max-fix` rounds with an open CRITICAL → end as **BLOCKED** with the report (no
escalation round). A returning finding (same file + rule) → stop at once.

### 5 Finish
`doc-writer` (Files owned from the plan) → `engineering-insights` wrap-up (main session only) → `pr-self-review`.
Report: spec/plan paths, run id, final state id, verdicts, fixed / deferred / backlog, suspicious-RED risks.
**Never commit or push** unless asked.

## Hard stops (the only reasons to wait for the user)
SPEC/PLAN not approved or changed · locked-test integrity failure · same failure signature twice or 2 fix attempts in
a wave · guard denial of an agent write · anything needing a SPEC/PLAN/locked-test change · env BLOCKED_ENV · a
returning finding · open CRITICAL after `max-fix`. Show command, exit code, log tail, and your recommendation.

## Hard rules
- Write `sdd-state.json` after every phase and wave before continuing.
- SKIPPED / BLOCKED_ENV / stale evidence is never PASS. Reuse evidence only for the same state id.
- Nothing outside the approved spec/plan is built; ideas → "Proposed extras (not planned)" in the report.
