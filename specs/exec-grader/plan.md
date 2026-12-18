# Plan: Deterministic execution grader for the eval harness
Plan for: exec-grader
Spec: specs/exec-grader/spec.md
Created: 2026-12-11
Status: draft
Mode: standard
Execution: single-agent — (a) one package (`evals/`), one track, tasks form a dependency chain: not met; (b) 9 tasks (> 6): met; (c) wall-clock over tokens: not met. Only (b) holds, so the default applies.
Arch plan review: required — adds a new module (`evals/src/exec/`) whose job is to execute untrusted, model-written code (sandbox, process control, filesystem and environment isolation); the main session runs `architecture-reviewer` in `plan` mode.

## Goal
Add an optional, deterministic execution grader in `evals/src/exec/` that extracts the test file from a model reply, runs it under an OS sandbox against one correct implementation and N mutants, classifies every run, and writes separate `exec` metrics next to the existing judge columns. Prove it on the discount case with model-free tests only.

## Non-goals
- Everything in the spec's Non-goals (no `minMutationScore`, no mutant generation, no coverage, no Windows, no other cases, nothing outside `evals/`).
- No change to `scripts/agent/*` (see Requirements review R-1, R-2).
- No change to the LLM judge, `grounding`, or the new regex `checks` already in the working tree.
- No benchmark run, no LLM eval, no subagent.

## Requirements review
- R-1 — `scripts/agent/checks_core.py:19` lists `PACKAGES = (server, client, reviewer-core, mcp)`; `acceptance.py:109` (`test:`), `red_check.py:61` and `lock_tests` reject any path outside them, and a `cmd:` item needs a `checks/<C>.json` for a package. So for `evals/` none of `test:`, the RED check, the sha256 lock or `cmd:` can run — assumption: use `file:`, `grep:` and `semantic:` acceptance only; the main session runs vitest in `evals/` itself, locks the test files by recording their sha256 in the RED report by hand, and the plan-verifier reads that. Extending `scripts/agent` is out of scope (AC-26); raise it as a separate change if wanted (Open question Q-1).
- R-2 — `plan_lint.py` needs every covered AC in a locked-test row or a `test:` line. Spec rows AC-23, AC-25, AC-26 are "manual". Assumption: add cheap model-free guard assertions for them in `poc.test.ts` (case config checks, no new dependency) in addition to the manual review, so the lint is satisfied and the claim is checkable.
- R-3 — spec AC-2 says the report goes to `extra.exec`. `record()` spreads `extra` onto the row top level (`evals/src/records/record.ts:83`), so the row key is `exec`; AC-21's flat columns (`exec_ok`, `mutation_score`, `strict_score`, `killed`, `survived`, `invalid`) are passed in the same `extra`. Both are consistent with the spec; no change to `record()`.
- R-4 — AC-2 says the grader runs "after grounding/judge scoring". Assumption: it runs whenever `execute` is set, including when the grounding gate fails and the judge is skipped (it is free and independent), and it never throws: any internal failure becomes a status in the report.
- R-5 — AC-18 requires per-platform `enforced`/`best_effort` per limit. The spec fixes no starting table. Assumption (to be confirmed by the T3 probe tests, never assumed): `timeout`, `outputCap`, `fileSize` = enforced; `memory`, `processes`, `tempSize` = best_effort on both platforms.
- R-6 — `bwrap` is not installed here (`sandbox-exec` is at `/usr/bin/sandbox-exec`). The Linux path can be tested only by argv-shape tests and the injected "no tool" case; its real execution is unverified on this machine. State this in `evals/README.md`; it is not hidden.
- R-7 — the track label set is `backend | ui`; `evals/` is Node tooling. All tasks use `backend`.

## Decisions (standard)
| # | Topic | Options | Recommended | Trade-offs & risks | Source |
|---|---|---|---|---|---|
| D-1 | How the suite is run | (a) vitest CLI with `--reporter=json --outputFile` inside the sandbox; (b) vitest Node API in-process; (c) plain `node --test` | (a) | Spec needs vitest report states (skipped/todo/only, collected vs executed). (b) would run model code in the eval process (AC-15 forbids). (c) changes the framework the model writes for. Cost: vitest start-up ~1 s per run, 5 runs per case | spec AC-6, AC-7, AC-15; `evals/package.json` (`vitest ^2.1.9`) |
| D-2 | macOS sandbox | SBPL profile written to the run's temp dir and passed as `sandbox-exec -f <profile>`; `(deny default)`, then allow only: exec of node, read of an allowlist, write of the temp dir | this | `sandbox-exec` is deprecated but present; a `(deny default)` profile needs probe-driven tuning for vitest (worker spawn, sysctl, mach lookups). If vitest cannot run under deny-default, do not loosen to allow-default: stop with NEEDS_CONTEXT | spec AC-15, AC-16, Non-functional |
| D-3 | Linux sandbox | `bwrap --unshare-all --die-with-parent` with `--ro-bind` of the same allowlist, `--bind` of the temp dir only, no network namespace | this | Needs unprivileged user namespaces; if `bwrap` is missing or fails a self-check, return `sandbox_unavailable` | spec AC-16 |
| D-4 | Limits | `ulimit -f` (file size) via `/bin/sh -c 'ulimit …; exec "$@"'`; wall-clock timer + process-group kill (`detached: true`, `process.kill(-pid)`) and a 1 MiB output reader in Node; memory, process count, temp-dir size as best-effort (V8 `--max-old-space-size`, `ulimit -u`, post-run size check) | this | Honest report beats a false guarantee (spec AC-16/AC-18). Do not use the `timeout` binary: it is absent on macOS | spec AC-18, AC-19; root `INSIGHTS.md` › "red_check.py: variadic --exclude swallows file args; no `timeout` on macOS" |
| D-5 | Run status classification | Pure function `classifyRun(report, stderr, exitCode, timedOut)`; patterns for `Failed to resolve import`/`Cannot find module` → `import_error`; `Transform failed`/`SyntaxError` → `compile_error`; failure inside a hook → `setup_error`; failure inside a test body → `assertion_fail` | this | Vitest message wording is the weak point: the patterns are fixed from real vitest output captured in T2/T4 tests, one real run per status, not from guesses | spec AC-12, EC-4, EC-5 |
| D-6 | Preflight cache | One JSON file per key in `evals/results/exec-preflight/`; key = sha256 over correct file, sorted mutant files, reference suite and a `PROFILE_VERSION` constant that is bumped when the sandbox profile changes; both ok and `invalid_spec` verdicts are cached | this | `results/` is git-ignored (`evals/.gitignore`) and append-only per README; a stale cache can only come from a changed key input, which changes the key | spec AC-9, Q-2 |
| D-7 | Where exec metrics live | Pass `extra: { exec: report, exec_ok, mutation_score, strict_score, killed, survived, invalid }` to `record()`; `stats.ts` reads them as optional keys; `benchmark.ts` adds separate rows | this | Optional keys only, old rows parse (spec NFR). No change to `outcome` (AC-2) | `evals/src/records/record.ts:43-83`, `stats.ts:36-54` |
| D-8 | Fixture layout and names | `evals/skills/unit-testing/fixtures/exec/discount/{impl.ok.ts, mutants/m1-boundary-100.ts, m2-boundary-500.ts, m3-wrong-rate.ts, m4-no-negative-check.ts, reference.suite.ts}`; the suite imports `./discount` and the grader copies the chosen impl to `discount.ts` in the temp dir | this | `tsconfig` excludes `**/fixtures/**`, and vitest `include` only matches `*.eval.ts` and `src/**/*.test.ts`, so these files are neither type-checked nor run by the normal suite. Do not reuse `discount.impl.ts` (it is the deliberately defective fixture of the "fix the implementation" case) | `evals/tsconfig.json`, `evals/vitest.config.ts` |
| D-9 | Testing `case.ts` without a model | Test file registers cases with `vi.mock` of `../tasks.js`, `../scoring/llm-judge.js`, `../exec/grade.js`, `../records/record.js`; a final test in the same file asserts on what the mocks captured (vitest runs a file's tests in order) | this | Avoids refactoring the runner just for testability | `evals/src/dsl/case.ts:75-120` |

## Global constraints
- No new dependency in `evals/package.json`; Node built-ins and the existing `vitest` only (AC-26).
- Commands run from inside `evals/` with pnpm: `pnpm typecheck`, `pnpm vitest run <file>`.
- All changes inside `evals/`; nothing from `evals/skills/**` imported by `evals/src/exec/**` (AC-3).
- Never pass model text on a command line: the suite is a file in the temp dir; the generated config is built from constants.
- Never log child output beyond status and counts; cap captured output at 1 MiB; parse the vitest JSON report defensively (size cap, shape check).
- The working tree already holds uncommitted edits made before this plan: `evals/src/dsl/case.ts` and `evals/src/index.ts` (regex `checks` field), new `evals/src/scoring/code-checks.ts` and its test, and `evals/skills/unit-testing/**` (including the removal of the AC-25 grounding strings). T7 and T8 modify on top of them and must not revert them.
- Model-free tests that run real vitest in the sandbox count toward the NFR "≤ 10 s per case"; keep each fixture suite to a handful of tests.

## Interfaces (standard)
All NEW, in `evals/src/exec/` unless noted; stubbed in T1 (`throw new Error('NOT_IMPLEMENTED')`), except types.
- `RunStatus = "pass" | "assertion_fail" | "compile_error" | "import_error" | "setup_error" | "timeout" | "crash" | "no_tests"` — `types.ts`, real in T1.
- `LimitMode = "enforced" | "best_effort"`; `Limits = { timeoutMs: number; outputBytes: number; memoryMiB: number; processes: number; fileMiB: number; tempMiB: number }` (defaults 30000, 1048576, 512, 64, 10, 10) — `types.ts`.
- `ExecSpec = { suiteFile: string; moduleFile: string; correct: string; mutants: { id: string; file: string }[]; referenceSuite: string; limits?: Partial<Limits> }` — generic, no skill-specific field; no `minMutationScore` (AC-22). `suiteFile` = file name the suite gets in the temp dir; `moduleFile` = file name the implementation gets; `correct`/`mutant.file`/`referenceSuite` = absolute paths.
- `ExecReport = { status: "ok" | "contract_violation" | "invalid_spec" | "invalid_suite" | "sandbox_unavailable"; executionOk: boolean; correctRun?: RunStatus; mutants: { id: string; status: "killed" | "survived" | "invalid" | "not_run"; run?: RunStatus }[]; total: number; killed: number; survived: number; invalid: number; mutationScore: number | null; strictScore: number; degraded: boolean; limits: Record<keyof Limits, LimitMode>; failingMutants?: string[]; reason?: string }` — `types.ts`.
- `extractSuite(reply: string): { ok: true; code: string } | { ok: false; reason: "no_block" | "multiple_blocks" | "no_tests" }` — `extract.ts`, T2.
- `classifyRun(input: { report: unknown; stderr: string; exitCode: number | null; timedOut: boolean }): { status: RunStatus; executed: number; collected: number; skipped: number }` — `classify.ts`, T2.
- `buildSandbox(opts: { platform: NodeJS.Platform; tempDir: string; nodePath: string; limits: Limits; which?: (cmd: string) => string | null }): { ok: true; argv: string[]; profileVersion: number; limits: Record<keyof Limits, LimitMode> } | { ok: false; reason: string }`; `allowedEnv(tempDir: string): Record<string, string>` — `sandbox.ts`, T3. `which` is injectable so "no tool" and "requirement not enforceable" are testable (AC-16).
- `runSuite(input: { suite: string; moduleSource: string; spec: Pick<ExecSpec, "suiteFile" | "moduleFile">; limits: Limits }): Promise<{ status: RunStatus | "sandbox_unavailable"; executed: number; collected: number; skipped: number; limits: Record<keyof Limits, LimitMode> }>` — `run-suite.ts`, T4. Also exports `renderVitestConfig(limits): string` (AC-6).
- `runPreflight(spec: ExecSpec, deps?: { run?: typeof runSuite; cacheDir?: string }): Promise<{ ok: true; cached: boolean } | { ok: false; failingMutants: string[]; reason: string }>`; `preflightKey(spec: ExecSpec): string` — `preflight.ts`, T5.
- `gradeExec(reply: string, spec: ExecSpec, deps?: { run?: typeof runSuite; preflight?: typeof runPreflight }): Promise<ExecReport>` — never throws — `grade.ts`, T6.
- `execColumns(report: ExecReport): Record<string, unknown>` (the `extra` object: `exec`, `exec_ok`, `mutation_score`, `strict_score`, `killed`, `survived`, `invalid`) — `grade.ts`, T6.
- `QualityCase.execute?: ExecSpec` — existing `evals/src/dsl/case.ts`, T7.
- `EvalRecord` gains optional `exec`, `exec_ok`, `mutation_score`, `strict_score`, `killed`, `survived`, `invalid` — existing `evals/src/records/stats.ts`, T7.

## Locked acceptance tests (standard)
All files NEW. Written after T1 (stubs) and before T2, by the main session in single-agent mode, never edited by an implementation task; sha256 recorded by hand (R-1). Test names carry the AC id.
| Test file (NEW) | Covers (AC ids) | Lane (unit / it / client) | Needs stubs from |
|---|---|---|---|
| `evals/src/exec/types.test.ts` | AC-3, AC-22 | unit | T1 |
| `evals/src/exec/extract.test.ts` | AC-4, AC-5 | unit | T1 |
| `evals/src/exec/sandbox.test.ts` | AC-15, AC-16, AC-17, AC-18 | unit | T1 |
| `evals/src/exec/run-suite.test.ts` | AC-6, AC-12, AC-19, AC-20 | unit | T1 |
| `evals/src/exec/preflight.test.ts` | AC-8, AC-9, AC-10 | unit | T1 |
| `evals/src/exec/grade.test.ts` | AC-7, AC-11, AC-13, AC-14 | unit | T1 |
| `evals/src/dsl/case.exec.test.ts` | AC-1, AC-2 | unit | T1 |
| `evals/src/records/exec-columns.test.ts` | AC-21 | unit | T1 |
| `evals/src/exec/poc.test.ts` | AC-23, AC-24, AC-25, AC-26 | unit | T1 (and fixtures from T8) |

`sandbox.test.ts` and `run-suite.test.ts` run real child processes under the sandbox with bounded probes (EC-9, EC-10); they are skipped, with an explicit reason, only when `buildSandbox` itself returns `sandbox_unavailable` (AC-16). `poc.test.ts` stays RED until T8 ships the fixtures, then goes GREEN; it is the last file to turn green.

## Waves (single-agent: an ordered list)
| Order | Tasks | Depends on |
|---|---|---|
| 0 | T1 | — |
| — | (locked tests written and sha256-recorded here) | T1 |
| 1 | T2 | T1 |
| 2 | T3 | T1 |
| 3 | T4 | T2, T3 |
| 4 | T5 | T4 |
| 5 | T6 | T2, T4, T5 |
| 6 | T7 | T6 |
| 7 | T8 | T6, T7 |
| 8 | T9 | T3, T8 |

## Tasks
### T1 — Types and stubs
- **Track:** backend · **Wave:** 0 · **Depends on:** —
- **Goal:** Create the real types and exact-signature stubs so the locked tests fail on assertions or `NOT_IMPLEMENTED`, never on a missing import.
- **Covers:** AC-3, AC-22
- **Files owned:** create: `evals/src/exec/types.ts`, `evals/src/exec/extract.ts`, `evals/src/exec/classify.ts`, `evals/src/exec/sandbox.ts`, `evals/src/exec/run-suite.ts`, `evals/src/exec/preflight.ts`, `evals/src/exec/grade.ts`
- **Read-only context:** `evals/src/dsl/case.ts:30-45`, `evals/src/records/record.ts:30-40`, `evals/src/artifacts/paths.ts`, `evals/tsconfig.json`
- **Steps:** 1. `types.ts` with the Interfaces above (real). 2. One stub file per remaining module exporting exactly the Interfaces signatures, body `throw new Error('NOT_IMPLEMENTED')`. 3. No import from `evals/skills/**` anywhere. 4. `pnpm typecheck`.
- **Insights to read:** —
- **Skills:** —
- **Risk:** normal — types only, nothing executes yet
- **Acceptance (typed, ids `T<n>.A<k>`, parsed by scripts/agent/acceptance.py):**
  - [T1.A1] file: `evals/src/exec/types.ts` exists
  - [T1.A2] file: `evals/src/exec/grade.ts` exists
  - [T1.A3] grep: `minMutationScore` in `evals/src/exec/types.ts` expect 0
  - [T1.A4] grep: `skills/` in `evals/src/exec/types.ts` expect 0
  - [T1.A5] semantic: `pnpm typecheck` in `evals/` exits 0 and every Interfaces symbol of this plan is exported with the stated signature (risk: normal)
- **Verify (local, targeted):** `pnpm typecheck` in `evals/`.

### T2 — Extraction and run classification (pure)
- **Track:** backend · **Wave:** 1 · **Depends on:** T1
- **Goal:** Implement `extractSuite` and `classifyRun` as pure functions.
- **Covers:** AC-4, AC-5, AC-12
- **Files owned:** modify: `evals/src/exec/extract.ts`, `evals/src/exec/classify.ts` · unit tests (free): `evals/src/exec/classify.test.ts`
- **Read-only context:** locked `evals/src/exec/extract.test.ts`; spec EC-1…EC-5
- **Steps:** 1. Unit test first. 2. `extractSuite`: exactly one fenced block tagged `ts|typescript|tsx|js`; text outside is ignored; zero or several → `ok:false`; a block with no `describe(`/`it(`/`test(` → `no_tests`. 3. `classifyRun`: read vitest JSON (`testResults[].assertionResults[].status`, suite-level `message`), apply D-5. Count `executed`, `collected`, `skipped` (skipped|pending|todo|only-excluded). 4. Bad JSON, oversized or wrong-shape report → `crash`, never throw. 5. The message patterns are fixed in T4 against real vitest output; keep them in one `const` table so T4 edits one place.
- **Insights to read:** —
- **Skills:** `security` (untrusted report parsing)
- **Risk:** normal — pure functions; the real-output tuning happens in T4
- **Acceptance (typed, ids `T<n>.A<k>`, parsed by scripts/agent/acceptance.py):**
  - [T2.A1] grep: `NOT_IMPLEMENTED` in `evals/src/exec/extract.ts` expect 0
  - [T2.A2] grep: `NOT_IMPLEMENTED` in `evals/src/exec/classify.ts` expect 0
  - [T2.A3] file: `evals/src/exec/classify.test.ts` exists
  - [T2.A4] semantic: `pnpm vitest run src/exec/extract.test.ts src/exec/classify.test.ts` in `evals/` passes, including the AC-4 and AC-5 tests (risk: normal)
- **Verify (local, targeted):** `pnpm typecheck` + `pnpm vitest run src/exec/extract.test.ts src/exec/classify.test.ts` in `evals/`.

### T3 — Sandbox
- **Track:** backend · **Wave:** 2 · **Depends on:** T1
- **Goal:** Build the OS-sandbox command (macOS `sandbox-exec`, Linux `bwrap`), the allowlisted environment and the per-limit enforcement report, failing closed.
- **Covers:** AC-15, AC-16, AC-17, AC-18
- **Files owned:** modify: `evals/src/exec/sandbox.ts` · unit tests (free): `evals/src/exec/sandbox-profile.test.ts`
- **Read-only context:** locked `evals/src/exec/sandbox.test.ts`; `evals/src/runtime/env.ts:20-40` (existing secret scrub, a different mechanism: the grader uses an allowlist, not a denylist); `evals/node_modules/vitest` layout
- **Steps:** 1. **Spike first** (before any other code): write the SBPL profile and run a trivial `node -e` and then `vitest run` on a one-test fixture under it; iterate on allow rules until vitest passes with `(deny default)`. If vitest cannot run without a broad allow rule, stop with `NEEDS_CONTEXT` and report which rule is needed; never fall back to `(allow default)`. 2. Profile: deny network; read allowlist = node binary and its libraries, system frameworks, `evals/node_modules`, the run's temp dir; write allowlist = the temp dir only; repository, `$HOME`, `.env` unreadable. 3. Linux: `bwrap` argv with `--unshare-all`, read-only binds of the same allowlist, one writable bind (temp dir), `--die-with-parent`; a self-check run before use. 4. `which` injection: missing tool, unsupported platform (Windows) or failed self-check → `{ ok:false, reason }`. 5. `allowedEnv`: only `PATH`, `HOME`=temp, `TMPDIR`=temp, `NODE_ENV=test`. 6. Limits table from R-5; flip any entry the bounded probe shows is not actually stopped. 7. `PROFILE_VERSION` constant, bumped on any profile change.
- **Insights to read:** —
- **Skills:** `security`
- **Risk:** high — security-critical in effect: it is the only barrier between model-written code and the developer's machine
- **Acceptance (typed, ids `T<n>.A<k>`, parsed by scripts/agent/acceptance.py):**
  - [T3.A1] grep: `NOT_IMPLEMENTED` in `evals/src/exec/sandbox.ts` expect 0
  - [T3.A2] grep: `deny default` in `evals/src/exec/sandbox.ts` expect >=1
  - [T3.A3] grep: `allow default` in `evals/src/exec/sandbox.ts` expect 0
  - [T3.A4] grep: `bypassPermissions|shell:\s*true` in `evals/src/exec/sandbox.ts` expect 0
  - [T3.A5] semantic: probe suites cannot reach the network, read the repository outside the allowlist, read `~/.ssh` or `.env`, see parent secrets in `process.env`, or write outside the temp dir; missing tool or unenforceable requirement returns `sandbox_unavailable` and executes nothing (risk: high)
  - [T3.A6] semantic: `pnpm vitest run src/exec/sandbox.test.ts src/exec/sandbox-profile.test.ts` in `evals/` passes, with any skip carrying the AC-16 reason (risk: high)
- **Verify (local, targeted):** `pnpm typecheck` + `pnpm vitest run src/exec/sandbox.test.ts src/exec/sandbox-profile.test.ts` in `evals/`.

### T4 — Run one suite
- **Track:** backend · **Wave:** 3 · **Depends on:** T2, T3
- **Goal:** Run one suite against one implementation in a fresh temp dir and return a classified status.
- **Covers:** AC-6, AC-12, AC-19, AC-20
- **Files owned:** modify: `evals/src/exec/run-suite.ts`, `evals/src/exec/classify.ts` (pattern table only) · unit tests (free): `evals/src/exec/run-suite-config.test.ts`
- **Read-only context:** locked `evals/src/exec/run-suite.test.ts`; `evals/src/exec/sandbox.ts` (T3)
- **Steps:** 1. Unit test first. 2. `renderVitestConfig`: `allowOnly: false`, `watch: false`, `reporters: ["json"]`, single worker, `testTimeout`/`hookTimeout` from limits, root = temp dir. 3. Create the temp dir (`mkdtemp`), write the suite, the implementation copy as `moduleFile`, the config and the profile; spawn the sandboxed vitest with `detached: true`, the allowlisted env, no shell. 4. Wall-clock timer kills the process group (`process.kill(-pid, 'SIGKILL')`); stdout/stderr readers stop at the output cap and kill on overflow. 5. Read the JSON report, hand it to `classifyRun`. 6. `finally`: kill any survivor, remove the temp dir, on every path. 7. Capture one real vitest output per status (pass, assertion_fail, compile_error, import_error, setup_error, timeout, no_tests) and correct the pattern table in `classify.ts` to match; add each as a fixture string in `classify.test.ts`-style tests.
- **Insights to read:** root `INSIGHTS.md` › "red_check.py: variadic --exclude swallows file args; no `timeout` on macOS" — no `timeout` binary, run vitest with the JSON reporter directly
- **Skills:** `security`
- **Risk:** high — spawns model-written code; process-group and cleanup bugs leak processes or files
- **Acceptance (typed, ids `T<n>.A<k>`, parsed by scripts/agent/acceptance.py):**
  - [T4.A1] grep: `allowOnly:\s*false` in `evals/src/exec/run-suite.ts` expect >=1
  - [T4.A2] grep: `NOT_IMPLEMENTED` in `evals/src/exec/run-suite.ts` expect 0
  - [T4.A3] grep: `shell:\s*true|\bexec\(|execSync` in `evals/src/exec/run-suite.ts` expect 0
  - [T4.A4] semantic: each of the eight statuses is produced by a real run; an infinite-loop suite ends as `timeout` with the process group killed; oversized output is capped; after every status the temp dir is gone and no child process of the run is alive (risk: high)
  - [T4.A5] semantic: `pnpm vitest run src/exec/run-suite.test.ts src/exec/run-suite-config.test.ts` in `evals/` passes (risk: high)
- **Verify (local, targeted):** `pnpm typecheck` + `pnpm vitest run src/exec/run-suite.test.ts src/exec/run-suite-config.test.ts` in `evals/`.

### T5 — Preflight and cache
- **Track:** backend · **Wave:** 4 · **Depends on:** T4
- **Goal:** Prove the fixtures are usable (reference suite passes on the correct file, kills every mutant, files differ) once per unchanged fixture set.
- **Covers:** AC-8, AC-9, AC-10
- **Files owned:** modify: `evals/src/exec/preflight.ts` · unit tests (free): `evals/src/exec/preflight-key.test.ts`
- **Read-only context:** locked `evals/src/exec/preflight.test.ts`; `evals/src/artifacts/paths.ts` (`RESULTS_DIR`)
- **Steps:** 1. Unit test first (key is stable for equal inputs, changes with any file or `PROFILE_VERSION`). 2. sha256 uniqueness check: all mutants differ pairwise and from the correct file. 3. Run the reference suite on the correct file (must be `pass`) and on each mutant (must be `assertion_fail`); a mutant with any other status or `pass` is a failing mutant id. 4. Cache read/write per D-6 under `RESULTS_DIR/exec-preflight/`; `cacheDir` injectable for tests. 5. Failure → `{ ok:false, failingMutants, reason }`; nothing about the generated suite here.
- **Insights to read:** —
- **Skills:** —
- **Risk:** normal — deterministic, fixture-only
- **Acceptance (typed, ids `T<n>.A<k>`, parsed by scripts/agent/acceptance.py):**
  - [T5.A1] grep: `NOT_IMPLEMENTED` in `evals/src/exec/preflight.ts` expect 0
  - [T5.A2] semantic: a repeated call on unchanged files is a cache hit with no run; editing any keyed file re-runs; a syntax-error mutant yields `ok:false` with its id (risk: normal)
  - [T5.A3] semantic: `pnpm vitest run src/exec/preflight.test.ts src/exec/preflight-key.test.ts` in `evals/` passes (risk: normal)
- **Verify (local, targeted):** `pnpm typecheck` + `pnpm vitest run src/exec/preflight.test.ts src/exec/preflight-key.test.ts` in `evals/`.

### T6 — Grade
- **Track:** backend · **Wave:** 5 · **Depends on:** T2, T4, T5
- **Goal:** Orchestrate extract → preflight → correct run → mutant runs and compute the report; never throw.
- **Covers:** AC-7, AC-11, AC-13, AC-14
- **Files owned:** modify: `evals/src/exec/grade.ts` · unit tests (free): `evals/src/exec/grade-score.test.ts`
- **Read-only context:** locked `evals/src/exec/grade.test.ts`; spec Edge cases EC-3, EC-4, EC-5, EC-7, EC-8
- **Steps:** 1. Unit test first for the score arithmetic. 2. Order: `extractSuite` → `contract_violation` (nothing runs); `runPreflight` → `invalid_spec`; run on correct; if not `pass` → `executionOk=false`, every mutant `not_run` counted as invalid, `mutationScore=null`; then each mutant. 3. Suite validity from the classified report, never from text: executed = 0, any skipped/pending/todo, or executed < collected → `invalid_suite`, no mutant counts as killed. 4. Per mutant: `killed` only if correct=`pass`, suite valid, mutant=`assertion_fail`; `survived` if mutant=`pass`; everything else `invalid`. 5. Numbers: `total = killed+survived+invalid`; `mutationScore = killed/(killed+survived)` or `null`; `strictScore = killed/total`; `degraded = invalid > 0`. 6. `sandbox_unavailable` from any run becomes the report status, nothing else executes. 7. `execColumns(report)` builds the flat `extra` object. 8. Wrap the whole body so an internal error returns a report with `reason`, not an exception.
- **Insights to read:** —
- **Skills:** —
- **Risk:** high — the kill rule decides what counts as a strong suite; a wrong rule makes infrastructure noise look like test strength (the central requirement)
- **Acceptance (typed, ids `T<n>.A<k>`, parsed by scripts/agent/acceptance.py):**
  - [T6.A1] grep: `NOT_IMPLEMENTED` in `evals/src/exec/grade.ts` expect 0
  - [T6.A2] grep: `from "\.\./\.\./skills|from "\.\./skills` in `evals/src/exec/grade.ts` expect 0
  - [T6.A3] semantic: a mutant is `killed` only on correct=`pass` + valid suite + mutant=`assertion_fail`; compile, import, setup, timeout and crash on a mutant are `invalid`; all-invalid gives `mutationScore=null`, `strictScore=0`, `degraded=true` (risk: high)
  - [T6.A4] semantic: `pnpm vitest run src/exec/grade.test.ts src/exec/grade-score.test.ts` in `evals/` passes (risk: high)
- **Verify (local, targeted):** `pnpm typecheck` + `pnpm vitest run src/exec/grade.test.ts src/exec/grade-score.test.ts` in `evals/`.

### T7 — Wiring: case field, record columns, benchmark columns
- **Track:** backend · **Wave:** 6 · **Depends on:** T6
- **Goal:** Let a case opt in with `execute`, write the report into the record, and show it in separate benchmark columns, leaving every existing case unchanged.
- **Covers:** AC-1, AC-2, AC-21
- **Files owned:** modify: `evals/src/dsl/case.ts`, `evals/src/records/stats.ts`, `evals/src/records/benchmark.ts`, `evals/src/index.ts` · unit tests (free): `evals/src/records/exec-summary.test.ts`
- **Read-only context:** locked `evals/src/dsl/case.exec.test.ts`, `evals/src/records/exec-columns.test.ts`; `evals/src/records/record.ts:43-83`; `evals/src/dsl/case.ts:75-120` (note: already edited by the regex `checks` work; keep it)
- **Steps:** 1. Unit test first. 2. `QualityCase.execute?: ExecSpec`. 3. In the existing `try` block, after grounding/judge: `if (c.execute) exec = await gradeExec(result.text, c.execute)` (R-4); in the `finally`, pass `extra: exec ? execColumns(exec) : undefined` to `record()`. No other change to the measure → record → assert order, and no assertion on `exec`. 4. `EvalRecord`: optional exec keys. 5. `stats.ts`: a helper that summarises exec rows (exec_ok rate, mean `mutation_score` skipping `null`, total invalid) only over rows that have `exec`. 6. `benchmark.ts`: separate rows `exec_ok`, `mutation_score`, `invalid` in the console table and in `benchmark.md`, shown only when at least one row has `exec`; `pass_rate` and judge columns unchanged. 7. Export `ExecSpec`, `ExecReport`, `gradeExec` from `src/index.ts`.
- **Insights to read:** —
- **Skills:** —
- **Risk:** normal — additive; a regression would show in the existing `stats.test.ts` and the AC-1 test
- **Acceptance (typed, ids `T<n>.A<k>`, parsed by scripts/agent/acceptance.py):**
  - [T7.A1] grep: `execute\?:` in `evals/src/dsl/case.ts` expect 1
  - [T7.A2] grep: `outcome` in `evals/src/exec/grade.ts` expect 0
  - [T7.A3] semantic: a case without `execute` produces a record row with no `exec` key and the same `outcome`; with `execute`, the row carries `exec` plus the six flat columns and `outcome` still depends only on grounding and judge (risk: normal)
  - [T7.A4] semantic: benchmark output keeps exec metrics in their own rows and never merges them into `pass_rate` (risk: normal)
  - [T7.A5] semantic: `pnpm vitest run src/dsl src/records` in `evals/` passes, including the existing `stats.test.ts` (risk: normal)
- **Verify (local, targeted):** `pnpm typecheck` + `pnpm vitest run src/dsl src/records` in `evals/`.

### T8 — Discount fixtures, case wiring, PoC
- **Track:** backend · **Wave:** 7 · **Depends on:** T6, T7
- **Goal:** Ship the proof of concept: one correct implementation, four mutants, a reference suite, the `execute` field on the discount case, and model-free end-to-end proof.
- **Covers:** AC-23, AC-24, AC-25, AC-26
- **Files owned:** create: `evals/skills/unit-testing/fixtures/exec/discount/impl.ok.ts`, `evals/skills/unit-testing/fixtures/exec/discount/mutants/m1-boundary-100.ts`, `evals/skills/unit-testing/fixtures/exec/discount/mutants/m2-boundary-500.ts`, `evals/skills/unit-testing/fixtures/exec/discount/mutants/m3-wrong-rate.ts`, `evals/skills/unit-testing/fixtures/exec/discount/mutants/m4-no-negative-check.ts`, `evals/skills/unit-testing/fixtures/exec/discount/reference.suite.ts` · modify: `evals/skills/unit-testing/unit-testing.cases.ts`
- **Read-only context:** `evals/skills/unit-testing/fixtures/discount.spec.md`, `discount.contract.ts`; locked `evals/src/exec/poc.test.ts`
- **Steps:** 1. `impl.ok.ts` implements AC-1…AC-5 of `discount.spec.md` (thresholds 100 and 500, 10% and 20%, `RangeError("subtotal must be >= 0")`, 2-decimal rounding). 2. Mutants: m1 `>` instead of `>=` at 100; m2 the same fault at 500; m3 wrong rate (e.g. 15% in the middle range); m4 no negative-input check. Each must differ from the correct file and from the others. 3. `reference.suite.ts` imports `./discount`, no randomness or clock, kills all four, passes on the correct file. 4. In the discount case add `execute: { suiteFile: "discount.test.ts", moduleFile: "discount.ts", correct, mutants, referenceSuite }` with absolute paths built from `fixtureReader`-style `import.meta.url` resolution, and one neutral sentence to the prompt: the module is `./discount` and the reply is one complete ```ts block; no testing rule words. 5. Only the discount case gets `execute`. 6. Do not touch the existing `checks`, `grounding` or `practices`.
- **Insights to read:** —
- **Skills:** —
- **Risk:** normal — fixtures and one data change; the preflight and `poc.test.ts` verify them
- **Acceptance (typed, ids `T<n>.A<k>`, parsed by scripts/agent/acceptance.py):**
  - [T8.A1] file: `evals/skills/unit-testing/fixtures/exec/discount/impl.ok.ts` exists
  - [T8.A2] file: `evals/skills/unit-testing/fixtures/exec/discount/reference.suite.ts` exists
  - [T8.A3] grep: `execute:` in `evals/skills/unit-testing/unit-testing.cases.ts` expect 1
  - [T8.A4] grep: `InvalidLlmOutputError|LlmUnavailableError|No commits` in `evals/skills/unit-testing/unit-testing.cases.ts` expect 0 (AC-25: already true in the working tree; this keeps it true)
  - [T8.A5] semantic: the discount prompt addition names only the module path and the single-block reply format; no mock, clock, snapshot, cleanup or naming rule appears in it (risk: normal)
  - [T8.A6] semantic: `pnpm vitest run src/exec/poc.test.ts` in `evals/` passes: strong reply → high `mutationScore`, weak reply → survivors, and one hand-written reply per failure mode of AC-5, AC-7 and AC-12 gives the expected report, with no model call (risk: normal)
- **Verify (local, targeted):** `pnpm typecheck` + `pnpm vitest run src/exec/poc.test.ts` in `evals/`.

### T9 — Documentation
- **Track:** backend · **Wave:** 8 · **Depends on:** T3, T8
- **Goal:** Document the grader, platform support, limitations and the best-effort limits.
- **Covers:** AC-18
- **Files owned:** modify: `evals/README.md`, `evals/skills/unit-testing/README.md`
- **Read-only context:** `evals/README.md` § "Safety", § "Deferred"; the final limits table from T3
- **Steps:** 1. New section in `evals/README.md`: what `execute` does, the `ExecSpec` fields, how to read `exec` and the flat columns, status meanings. 2. Platform table: macOS `sandbox-exec` (deprecated, macOS limits best-effort), Linux `bwrap` (needs unprivileged user namespaces; real execution not verified on the author's machine, R-6), Windows unsupported. 3. A table of each limit with `enforced`/`best_effort` per platform and the reason (AC-18). 4. State the non-goal: no `minMutationScore` yet. 5. In the unit-testing README replace "not implemented yet" with the actual state: discount case runs the grader, the other six do not. Documentation only; no spec text copied.
- **Insights to read:** —
- **Skills:** —
- **Risk:** low
- **Acceptance (typed, ids `T<n>.A<k>`, parsed by scripts/agent/acceptance.py):**
  - [T9.A1] grep: `sandbox-exec` in `evals/README.md` expect >=1
  - [T9.A2] grep: `best_effort` in `evals/README.md` expect >=1
  - [T9.A3] grep: `not implemented yet` in `evals/skills/unit-testing/README.md` expect 0
  - [T9.A4] semantic: every limit reported in `exec.limits` appears in the README table with its platform status and reason (risk: normal)
- **Verify (local, targeted):** none beyond re-reading the sections; the gate runs `pnpm typecheck` and the full `pnpm vitest run` in `evals/` (AC-26).

## Risks
- vitest does not run under a `(deny default)` profile without a broad allow rule — T3 spikes first; on failure stop and ask, never fall back to allow-default (that would break AC-15).
- Vitest message wording changes between versions and breaks `classifyRun` — patterns come from real captured output (T4) and live in one table; a version bump re-runs `run-suite.test.ts`.
- Real-vitest tests are slow — bounded fixture suites, 5 runs per case, 30 s cap; CI cost is seconds, not tokens.
- A leaked child process or temp dir from a failed run — `finally` cleanup in T4 plus a test that checks both after every status (AC-20).
- Linux path unverified locally (R-6) — argv-shape tests plus the README disclosure; first Linux CI run is the real check.
- The SDD scripts cannot lock or RED-check tests under `evals/` (R-1) — manual sha256 record by the main session; the plan-verifier must treat that record as the evidence.
- Existing uncommitted edits in `case.ts`/`index.ts` — T7 builds on them; a careless revert would drop the regex `checks` feature.

## Follow-ups
- Extend `scripts/agent` `PACKAGES` to include `evals` so `lock_tests`, `red_check`, `acceptance.py test:` and `cmd:` work for it (separate change, outside this spec).
- Docs: `evals/README.md` and the unit-testing README are written in T9 by the implementer; `doc-writer` is not needed.
- A later spec: `minMutationScore` gate once PoC numbers exist; the other six unit-testing cases; agent cases.
- Engineering insight at wrap-up (main session): the SDD tooling's package whitelist excludes `evals/`.

## Proposed extras (not planned)
- A `pnpm eval:exec-preflight` script that runs only the preflight for a case, to debug fixtures without a model.
- Reporting `exec` in `pnpm eval:repeat` output (today only the benchmark shows it).

## Open questions / assumptions
- Q-1 — extend `scripts/agent` to cover `evals/`, or keep manual locking for this feature? — default assumed: manual locking, no script change (AC-26).
- Q-2 — is `bwrap`-based Linux execution required to be run once before merge, or is argv-shape testing plus the README disclosure enough? — default assumed: enough for this feature; verify on first Linux CI run.
- Q-3 — the starting limits table (R-5) — default assumed as stated, to be corrected by the T3 probe results.
