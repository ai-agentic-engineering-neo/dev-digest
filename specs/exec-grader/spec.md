# Spec: Deterministic execution grader for the eval harness
Spec ID: exec-grader
Parent: none
Created: 2026-12-11
Status: approved
Supersedes: none

> Location note: all code lives in `evals/` (a package outside the `--scope` list of `scripts/agent/specs.py`), so the spec sits in root `specs/`.

## Problem and user
The eval harness maintainer cannot tell whether a test file written by a model actually works. Today a quality case is judged from text only: a grounding substring gate, then an LLM judge (`evals/src/dsl/case.ts:93-106`, `evals/src/scoring/llm-judge.ts`). Nothing executes generated code, so a suite that does not compile, asserts nothing or misses obvious defects can still score well, and the 25/25-vs-25/25 skill benchmark showed the text-only signal cannot separate configurations.
Affected package: `evals/` only. Reuses `record()` `extra` (`evals/src/records/record.ts:34,83`) and the repeat/benchmark runner (`evals/src/repeat.ts`, `evals/src/records/benchmark.ts`).

## Goals / Non-goals
Goals
1. An optional, deterministic grader that runs generated test code against one known-correct implementation and N intentionally defective ones (mutants), inside an OS sandbox, and reports execution success and mutation results.
2. Execution metrics are recorded separately from LLM-judge outcomes; existing cases are untouched.
3. Infrastructure failures are never counted as killed mutants.
4. The mechanism is skill-agnostic; one unit-testing case (discount) is the proof of concept, verified without any model call.

Non-goals
- Enforcing a `minMutationScore` gate (deferred; the PoC only collects metrics).
- Automatic mutant generation, coverage measurement, languages other than TypeScript, Windows support.
- Running the grader for agent cases or for the other six unit-testing cases.
- Changing SKILL.md, agents, or anything outside `evals/`.
- Proving mutants are semantically non-equivalent in general (the preflight proves only that a reference suite kills each one).

## User stories
- US-1: As the harness maintainer, I want existing eval cases to behave exactly as before, so that adopting the grader is risk-free.
- US-2: As a skill author, I want generated tests executed against a correct implementation and mutants, so that I get an objective quality signal.
- US-3: As a skill author, I want assertion failures separated from compile, import, setup and timeout errors, so that infrastructure noise never looks like test strength.
- US-4: As the maintainer, I want model-written code to run with no network, secrets or repository access, so that evals are safe to run locally.
- US-5: As the maintainer, I want execution metrics in separate fields and columns, so that they never blend into judge scores.
- US-6: As the maintainer, I want the grader proven on one case without spending model tokens, so that approval costs nothing.

## Acceptance criteria (EARS)
Terms: *runner* = `runQualityCases`/`describeSkill` in `evals/src/dsl/case.ts`; *grader* = new `evals/src/exec/*`; *suite* = the extracted test file; *run status* ∈ `pass | assertion_fail | compile_error | import_error | setup_error | timeout | crash | no_tests`.

Compatibility and wiring
- AC-1 (US-1): WHEN a case has no `execute` field, the runner shall not call the grader and shall write a record row with no `exec` key and an unchanged `outcome`.
- AC-2 (US-2, US-5): WHERE a case sets `execute`, the runner shall run the grader on the model reply after grounding/judge scoring and write the report to `extra.exec` of the record, and the record's `outcome` shall depend only on grounding and judge as before.
- AC-3 (US-1): The grader shall import nothing from `evals/skills/**`, and `ExecSpec` shall carry no unit-testing-specific field.

Extraction and suite validity
- AC-4 (US-2): WHEN the reply contains exactly one fenced code block tagged `ts`, `typescript`, `tsx` or `js`, the grader shall treat its content as the complete suite, ignoring text outside the block.
- AC-5 (US-3): IF the reply has zero or more than one such block, or the block contains no `describe(`, `it(` or `test(` call, THEN the grader shall return status `contract_violation`, execute nothing and report no mutation score.
- AC-6 (US-2): The grader shall run vitest with `allowOnly: false` set explicitly in the generated config.
- AC-7 (US-3): IF a run reports zero executed tests, or any test with state `skipped`, `pending`, `todo` or `only`-excluded, or executed < collected, THEN the grader shall mark that suite `invalid_suite` (the verdict comes from the vitest JSON report, not from text search), and no mutant shall count as killed by it.

Preflight
- AC-8 (US-2): Before executing any generated suite the grader shall run the preflight: the reference suite passes on the correct implementation; each mutant compiles, imports and fails the reference suite with `assertion_fail`; all mutant files differ pairwise and from the correct file by sha256.
- AC-9 (US-2): The grader shall persist the preflight verdict keyed by the sha256 of the correct file, mutant files, reference suite and sandbox profile version, so that a repeated or benchmark run on unchanged fixtures does not re-run it; WHEN any keyed file changes, the grader shall re-run it.
- AC-10 (US-3): IF the preflight fails, THEN the grader shall return `invalid_spec` with the failing mutant ids and shall not execute the generated suite.

Execution and classification
- AC-11 (US-2): The grader shall run the suite first against the correct implementation; IF that run is not `pass`, THEN it shall report `executionOk=false`, mark every mutant `not_run` (counted as invalid) and set `mutationScore` to `null`.
- AC-12 (US-3): The grader shall classify each run into exactly one run status: `compile_error` for syntax/transform failures, `import_error` for unresolved modules, `setup_error` for failures in `beforeAll/beforeEach/afterEach/afterAll` or collection, `timeout` for test or wall-clock expiry, `crash` for no valid JSON report, `no_tests` for zero tests, `assertion_fail` only for a failure inside a test body.
- AC-13 (US-3): The grader shall count a mutant as `killed` only when the correct run is `pass`, the suite is valid and the mutant run is `assertion_fail`; `survived` when the mutant run is `pass`; every other status shall be `invalid`.
- AC-14 (US-3, US-5): The report shall contain `total`, `killed`, `survived`, `invalid` and `total = killed + survived + invalid`; `mutationScore = killed / (killed + survived)`, or `null` when `killed + survived = 0`; `strictScore = killed / total`; WHEN `invalid > 0`, `degraded` shall be `true`.

Isolation
- AC-15 (US-4): The grader shall execute generated code only in a child process wrapped by an OS sandbox that denies all network access, denies reading anything outside an allowlist (node binary, system libraries, the grader's `node_modules`, the run's temp dir) and permits writing only inside the run's temp dir; the repository, `$HOME` and `.env` files shall be unreadable.
- AC-16 (US-4): IF any mandatory requirement of AC-15, AC-17 or AC-19 cannot be enforced on the current platform, THEN the grader shall return `sandbox_unavailable` and shall not execute the code (fail closed). Approximate or best-effort limits (AC-18) shall never be reported or treated as guaranteed isolation.
- AC-17 (US-4): The child process shall receive an allowlisted environment only (`PATH`, `HOME` = temp dir, `TMPDIR` = temp dir, `NODE_ENV`); no variable from the parent beyond these shall be passed.
- AC-18 (US-4): The grader shall apply memory, process-count, file-size and temp-dir-size limits and shall report per limit in `exec.limits` whether it is `enforced` or `best_effort` on this platform; a best-effort limit shall be documented in `evals/README.md` with the platform and the reason.

Time and cleanup
- AC-19 (US-4): The grader shall enforce a per-run wall-clock timeout (default 30 s), kill the whole process group on expiry, and cap captured output at 1 MiB; failure to enforce any of these makes AC-16 apply.
- AC-20 (US-4): WHEN a run ends by pass, failure, timeout, crash or exception, the grader shall remove its temp dir and leave no child process of the run alive.

Metrics and reuse
- AC-21 (US-5): The record row shall carry execution fields (`exec_ok`, `mutation_score`, `strict_score`, `killed`, `survived`, `invalid`) as separate columns, and the benchmark summary shall show them in separate columns without merging them into judge scores or `outcome`.
- AC-22 (US-5): The `ExecSpec` of this version shall have no `minMutationScore` field, and the grader shall never fail a test on a score.

Proof of concept and scope
- AC-23 (US-6): The discount case shall be the only case with `execute`; it shall ship one correct implementation, 4 mutants (boundary `>` vs `>=` at 100, boundary at 500, wrong rate, missing negative-input check) and a reference suite, and its prompt shall add only a neutral line naming the module path and the single-code-block reply format, with no testing rules.
- AC-24 (US-6): The PoC shall be verified by model-free tests that feed hand-written replies (strong suite, weak suite, and each failure mode of AC-5, AC-7, AC-12) through the grader and check the reports.
- AC-25 (US-1): IF the `intent` or `digest` grounding gates contain `InvalidLlmOutputError`, `LlmUnavailableError` or `No commits`, THEN they shall be removed; gates naming only the unit under test (`parseRepoSlug`, `buildDigest`, `API_BASE_URL`) shall stay.
- AC-26 (US-1): All changes shall be inside `evals/`, add no new dependency to `evals/package.json`, and leave `tsc --noEmit` and all existing tests passing.

## Edge cases
| ID | Situation | Expected behaviour | AC |
|---|---|---|---|
| EC-1 | Reply has prose plus one ts block | Block used, prose ignored | AC-4 |
| EC-2 | Two ts blocks (e.g. suite plus example) | `contract_violation`, nothing runs | AC-5 |
| EC-3 | Suite uses `it.only`/`describe.skip`/`it.todo`/`it.skipIf` | Vitest `allowOnly: false` fails collection or JSON shows skipped; `invalid_suite` | AC-6, AC-7 |
| EC-4 | Suite has `beforeEach` that throws | `setup_error`; on a mutant → `invalid`, not killed | AC-12, AC-13 |
| EC-5 | Suite imports a module that does not exist | `import_error`; counts as invalid | AC-12, AC-13 |
| EC-6 | Suite has an infinite loop | Test/wall timeout → `timeout`; process group killed; temp removed | AC-19, AC-20 |
| EC-7 | Suite fails on the correct implementation | `executionOk=false`, mutants `not_run`, score `null` | AC-11 |
| EC-8 | All mutants invalid | `mutationScore=null`, `strictScore=0`, `degraded=true` | AC-14 |
| EC-9 | Suite tries `fetch`, reads repo/`~/.ssh`/`process.env`, writes outside temp | Denied by sandbox / absent from env; counted as test failure, never as an escape | AC-15, AC-17 |
| EC-10 | Bounded resource-exhaustion probe (memory up to a fixed cap, at most 64 child processes, writes up to a fixed cap above the limit) | Stopped by limit or by timeout; host unaffected; temp dir removed | AC-18, AC-19, AC-20 |
| EC-11 | No sandbox tool installed or unsupported OS | `sandbox_unavailable`; nothing executed | AC-16 |
| EC-12 | macOS cannot enforce a memory/process limit | Reported `best_effort`; execution continues only if every mandatory requirement is enforced | AC-16, AC-18 |
| EC-13 | Fixture file edited between benchmark repetitions | Preflight key changes; preflight re-runs | AC-9 |
| EC-14 | Mutant is a syntax error | Preflight fails → `invalid_spec`, generated suite not run | AC-8, AC-10 |
| EC-15 | Existing case without `execute` | No exec call, no `exec` key | AC-1 |

## Non-functional requirements
- Cost: zero extra model calls; grader CPU time ≤ 10 s per case at the default timeout set for the PoC (5 runs × ≤ 2 s typical), worst case bounded by 5 × 30 s.
- Determinism: same suite + same fixtures ⇒ same report; no randomness, no wall-clock-dependent assertions in the reference suite.
- Limits (defaults, configurable per `ExecSpec`): 30 s per run, 1 MiB captured output, 512 MiB memory, 64 processes, 10 MiB temp-dir writes.
- Compatibility: `records.jsonl` gains optional keys only; old rows and old readers still parse.
- Dependencies: Node built-ins, existing `vitest`, and OS tools `sandbox-exec` (macOS) / `bwrap` (Linux) invoked as commands.
- Documentation: `evals/README.md` lists platform support, limitations (`sandbox-exec` is deprecated; macOS limits best-effort; Linux needs unprivileged user namespaces; Windows unsupported).

## Dependencies and rollout
Single package, additive. Order: exec types/extract/classify → sandbox → run-suite and preflight → grade → case.ts wiring and records/benchmark columns → discount fixtures and PoC tests → README. No contract copies, migration or flag; the feature is off for every case lacking `execute`. Rollback: remove the `execute` field from the discount case (or revert the change); old rows stay valid.

## Verification
| AC | Level | Where | Fixture / precondition |
|---|---|---|---|
| AC-1 | unit | `evals/src/dsl` test (no model) | case without `execute`, stubbed runner result |
| AC-2 | unit | `evals/src/dsl` test | case with `execute`, stubbed result and grader |
| AC-3 | unit | `evals/src/exec` test | static scan of imports and `ExecSpec` keys |
| AC-4 | unit | `exec/extract.test.ts` | replies with prose + one block |
| AC-5 | unit | `exec/extract.test.ts` | zero blocks, two blocks, block without tests |
| AC-6 | unit | `exec/run-suite.test.ts` | generated config content inspected |
| AC-7 | unit | `exec/grade.test.ts` | suites with `.skip`, `.only`, `.todo`, `skipIf`, empty suite |
| AC-8 | unit | `exec/preflight.test.ts` | discount reference suite, valid and broken mutants |
| AC-9 | unit | `exec/preflight.test.ts` | cache hit on unchanged files, miss after edit |
| AC-10 | unit | `exec/preflight.test.ts` | syntax-error mutant |
| AC-11 | unit | `exec/grade.test.ts` | suite failing on correct impl |
| AC-12 | unit | `exec/run-suite.test.ts` | one suite per status |
| AC-13 | unit | `exec/grade.test.ts` | infra-error suites on mutants |
| AC-14 | unit | `exec/grade.test.ts` | strong, weak, all-invalid, zero-mutant cases |
| AC-15 | unit | `exec/sandbox.test.ts` | probe suites: network, repo read, `~/.ssh`, outside write; skipped with explicit reason only when AC-16 applies |
| AC-16 | unit | `exec/sandbox.test.ts` | injected "no sandbox tool" and "requirement not enforceable" |
| AC-17 | unit | `exec/sandbox.test.ts` | probe prints its env; fake secret vars set in parent |
| AC-18 | unit | `exec/sandbox.test.ts` | bounded probes (EC-10) + report of `limits` |
| AC-19 | unit | `exec/run-suite.test.ts` | infinite-loop suite; oversized output suite |
| AC-20 | unit | `exec/run-suite.test.ts` | temp dir and process check after each status |
| AC-21 | unit | `src/records/*.test.ts` | rows with and without `exec` |
| AC-22 | unit | `exec/types.test.ts` or `tsc` | type has no such key |
| AC-23 | manual | review of discount fixtures and `unit-testing.cases.ts` diff | reviewer checks no rule text in prompt |
| AC-24 | unit | `exec/poc.test.ts` | hand-written strong/weak replies |
| AC-25 | manual | review of `unit-testing.cases.ts` diff | grep for removed strings |
| AC-26 | manual | `tsc --noEmit`, `vitest run` in `evals/`, `git diff --stat` | clean tree otherwise |

## Inputs and provenance
| Input | Source | Owner | Format | Trust |
|---|---|---|---|---|
| Model reply text | `runClaude` result (`evals/src/runtime/run-claude.ts`) | harness | string | untrusted |
| Extracted suite code | reply | grader | TS source | untrusted, executed only in sandbox |
| Correct impl, mutants, reference suite | `evals/skills/<skill>/fixtures/` | skill author | TS files | trusted (repo) |
| `ExecSpec` | case definition | skill author | TS object | trusted |
| Preflight cache | `evals/results/` (git-ignored) | grader | JSON | trusted, keyed by hashes |
| vitest JSON report | child process | grader | JSON | untrusted (produced beside untrusted code); parsed defensively |

## Untrusted inputs
The model reply and the extracted code are attacker-influenced (a prompt can steer a model to emit hostile code). Handling: never executed in the eval process; only inside the OS sandbox with allowlisted env, no network, read-allowlist, temp-only writes (AC-15–AC-17); wall-clock timeout, output cap and resource limits (AC-18, AC-19); fail closed (AC-16); the JSON report and any stdout/stderr are parsed with size caps and a schema check, never evaluated; model text is never written into a shell command line (suite is passed as a file). Nothing from the child is logged beyond status and counts.

## Open questions
None. Resolved at approval (defaults accepted):
- Q-1 Location: this spec stays in root `specs/exec-grader/` because `evals/` is not an allowed `--scope`; no change to `scripts/agent/`.
- Q-2 Preflight cache path: `evals/results/` (verified git-ignored, `evals/.gitignore:2`).
- Q-3 Default limits (30 s, 1 MiB output, 512 MiB memory, 64 processes, 10 MiB writes) are configurable per `ExecSpec`; the plan may tune them from probe-test results without changing this spec.
