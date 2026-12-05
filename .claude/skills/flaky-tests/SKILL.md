---
name: flaky-tests
description: "Reads new/modified test files in the current branch's diff and flags the code patterns that make a Vitest suite non-deterministic — real timers, wall-clock dates, un-awaited async, order-dependent shared state, real network/IO, un-seeded randomness, timing-based assertions. Separates hermetic *.test.ts (must be isolated) from DB-backed *.it.test.ts (testcontainers is allowed) and applies the right rule to each. BLOCKS when a CRITICAL flakiness source ships (real sleep, dangling timer, uncaught rejection, DB state leak between hermetic runs). Pairs with pr-self-review, uncovered-branches, edge-cases, and over-mocking — invoke before opening a pull request or whenever the user asks 'is this test flaky?', 'why did CI pass locally and fail on the runner?', 'are my timers fake?'. Trigger terms: flaky tests, intermittent failure, non-deterministic test, real timer, setTimeout in test, Date.now in test, race condition, test ordering, shared state leak, before pull request."
metadata:
  tags: workflow, testing, flakiness, vitest, pre-pr, severity-gate, devdigest
---

# Flaky Tests — DevDigest

A pre-PR check that answers one question: **do the tests my diff adds or changes depend on anything the next run can't reproduce?**

A flaky test is one that can pass today and fail tomorrow on the same commit — the usual suspects are real timers, wall-clock reads, un-awaited promises, shared module-level state, real network I/O, un-seeded randomness, and `toBeLessThan(ms)`-style timing assertions. This skill walks the AST of changed test files, scores each signal, and refuses to green-light a PR that ships a known source of intermittent failure.

Invoke explicitly. Use it:
- After writing or changing tests, before `pr-self-review` / `gh pr create`.
- When the user says *"is this test flaky?"*, *"why does CI fail intermittently?"*, *"my test passes locally but not on CI."*
- When a reviewer asks about determinism on a specific suite.

## When to use

Load when the diff contains:
- `*.test.ts` / `*.test.tsx` / `*.spec.ts` under `server/src/`, `client/src/`, or `reviewer-core/src/`.
- …OR an integration test (`*.it.test.ts`) under `server/` — these are testcontainer-backed and have **different** rules (see Step 2).

Skip for:
- Doc-only, config, lockfile, migration-only, or generated-code diffs.
- Snapshot updates (`__snapshots__/`, `*.snap`).
- `e2e/` specs — browser flows have their own retry / isolation story.
- Pure refactors inside a test file with no new assertion or no new async / timer / IO call.

## Core principle

**A test that can fail without a code change is a bug — not a nuisance.** The skill doesn't score "quality" or style; it enumerates concrete sources of non-determinism. It separates hermetic tests (must have none) from integration tests (testcontainers is explicitly allowed) and applies the right rule to each. CRITICAL flakiness blocks the merge.

## Step 1 — Detect scope

Run in order, use the first with output:

```sh
git diff --name-only --diff-filter=ACMR origin/main...HEAD
git diff --name-only --diff-filter=ACMR HEAD
git status --porcelain
```

Classify every test file:

| Bucket | Match | Allowed shape |
|---|---|---|
| **Hermetic unit** | `*.test.ts(x)` not ending in `.it.test.ts` | No real time, no real net, no real DB. Mocks + fake timers + in-memory. |
| **Integration (DB-backed)** | `*.it.test.ts` under `server/` | Real Postgres via testcontainers is allowed; real HTTP out is NOT. |
| **E2E** (out of scope) | `e2e/**` | Skip. |

Empty list → emit `NO TEST DIFFS TO ANALYZE` and exit.

## Step 2 — The flakiness-signal taxonomy

For each in-scope test file, AST-scan for these signals. Context matters — the hermetic bucket is strict; the integration bucket relaxes the IO rule but *not* the timer or ordering rules.

| # | Signal | What to find | Why it flakes |
|---|---|---|---|
| 1 | **Real `setTimeout` / `setInterval` / `setImmediate`** in a test body or `beforeEach` | Any timer-queuing call not preceded by `vi.useFakeTimers()` | Scheduler jitter + CI load slow the callback past the assertion |
| 2 | **`new Date()` / `Date.now()`** inside the assertion or setup | Wall-clock reads without `vi.setSystemTime(...)` | Day boundary, DST, leap second rolls over mid-run |
| 3 | **Un-awaited async** | A call that returns a Promise and is neither `await`-ed nor returned | The assertion races the resolution |
| 4 | **Dangling microtask / timer leaks** | `vi.useFakeTimers()` without a matching `vi.useRealTimers()` in `afterEach`, or `setTimeout(..., 0)` with no `vi.runAllTimers()` | Later tests inherit fake timers and silently hang |
| 5 | **Shared module-level state** | Mutable top-level `let` / `const arr = []` reset only by import order | Test N relies on test N-1's side effect |
| 6 | **Order dependence** | Uses `it.only`, numeric-prefixed `it("1 ... ")`, or asserts on insertion order of a non-ordered structure | Reordering the file changes the result |
| 7 | **Real network / IO** in a hermetic test | `fetch(` / `http.request` / `Octokit` / `simple-git` / `fs.promises.write*` with a real path | External service goes down → red suite |
| 8 | **Un-seeded randomness** | `Math.random()`, `crypto.randomUUID()`, `faker.*` without a seed, when the value is in the assertion | Occasional collision |
| 9 | **Timing-based assertion** | `expect(duration).toBeLessThan(ms)`, `expect(start - end).toBeLessThanOrEqual(ms)` | CI load changes elapsed time |
| 10 | **Test imports `server/src/app.ts`** without closing the app | `buildApp()` called with no `app.close()` in `afterAll` | DevDigest's run-reaper on boot leaves state across tests |
| 11 | **`vi.spyOn` not restored** | `vi.spyOn(...)` with no `vi.restoreAllMocks()` in `afterEach` | Spy leaks into next file |
| 12 | **Expect inside a callback with no `done` / `return`** | `arr.forEach(x => expect(x).toBe(y))` where `x` is produced async | Early green when assertion never runs |
| 13 | **SSE / WebSocket wait with real sleep** (`server/src/platform/sse.ts` consumers) | `await new Promise(r => setTimeout(r, N))` where `N > 0` | Scheduler-sensitive; CI fails |
| 14 | **Integration test that mutates a shared row** | `*.it.test.ts` updates a seed row without a per-test tx or cleanup | Parallel test files collide in the same testcontainer DB |

Add a signal only when the pattern matches literally in the diff's test file, not in the production code it imports.

## Step 3 — Severity grading

| Severity | Trigger |
|---|---|
| **CRITICAL** | Signal 1 (real timer with no fake), 4 (timer leak into next test), 7 (real network in hermetic suite), 10 (unclosed `buildApp`), 13 (real SSE sleep), 14 (shared-row mutation without cleanup). Each of these is a known DevDigest incident template — ship them and the suite will fail intermittently in CI. |
| **WARNING** | Signals 2, 3, 5, 6, 8, 9, 11, 12. Correctness risk, not always observable locally, will bite on a different machine / in CI. |
| **INFO** | Signal 2 when the date is only used to format output (never asserted on); Signal 8 when the random value is logged but not asserted. Worth noting, not blocking. |

Pick the higher when two apply. Integration-bucket files get Signal 7 downgraded to WARNING for *testcontainer* hits (that's the point), but CRITICAL stays for real external URLs.

## Step 4 — Suggest fixes per signal

Propose the smallest repair inline — don't write it to disk. Match the DevDigest Vitest shape (`describe/it`, `beforeEach` setup, `afterEach` cleanup).

- **Signal 1 (real `setTimeout`)** →
  ```ts
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  // inside the test:
  vi.advanceTimersByTime(1_000);
  ```
- **Signal 2 (wall-clock)** →
  ```ts
  vi.setSystemTime(new Date("2026-01-15T00:00:00Z"));
  ```
- **Signal 3 (un-awaited)** → `await fn()` or `return fn()` in the arrow body.
- **Signal 7 (real network)** → `vi.mock("octokit", () => ({ Octokit: vi.fn() }))` or inject a fake via the container override hooks (see `server/src/platform/container.ts` `ContainerOverrides`).
- **Signal 10 (unclosed `buildApp`)** →
  ```ts
  let app: FastifyInstance;
  beforeAll(async () => { app = await buildApp({ overrides: { ... } }); });
  afterAll(async () => { await app.close(); });
  ```
- **Signal 13 (SSE real sleep)** → replace with `vi.waitFor(() => expect(events).toContainEqual(...))`.
- **Signal 14 (`*.it.test.ts` shared-row mutation)** → wrap mutating test in a per-case DB transaction that rolls back in `afterEach`, OR pick a workspace-scoped fixture row that the suite owns exclusively.

Keep each repair snippet ≤ 10 lines. If the same signal fires in ≥ 3 places inside the same `describe`, coalesce into one finding with a fix-for-the-block suggestion.

## Step 5 — Verdict & merge gate

- `MERGE BLOCKED` — any CRITICAL. State the exact `test-file:line` and which signal triggered. Refuse to approve a `gh pr create` / `git push` unless the user says *"accept the flake risk"*, *"proceed anyway"*, or *"will cover in follow-up #<link>"*.
- `READY — WITH GAPS` — ≥ 1 WARNING, 0 CRITICAL. Surface the WARNING list + repair snippets.
- `READY` — only INFO or clean.

Overrides are recorded verbatim in the final chat message.

## Step 6 — Report format

Emit one Markdown block. Keep it skimmable.

```
# Flaky Tests — <branch> vs main

## Scope
- Hermetic test files: 2
  - server/src/modules/skills/service.test.ts
  - client/src/app/skills/_components/SkillsView/SkillsView.test.tsx
- Integration test files: 1
  - server/src/modules/skills/routes.it.test.ts
- Skipped: 0

## Signals
| Severity | File:Line | Signal | Fix |
| CRITICAL | server/src/modules/skills/service.test.ts:34 | #1 real setTimeout (no fake timers) | vi.useFakeTimers in beforeEach + vi.advanceTimersByTime |
| CRITICAL | server/src/modules/skills/service.test.ts:71 | #10 buildApp() with no app.close() | wrap in beforeAll/afterAll with await app.close() |
| WARNING  | client/src/app/skills/_components/SkillsView/SkillsView.test.tsx:12 | #3 un-awaited mutateAsync | await user.click; await userEvent.type |
| WARNING  | server/src/modules/skills/routes.it.test.ts:18 | #14 mutates seeded workspace row | wrap test body in a tx that rolls back in afterEach |
| INFO     | server/src/modules/skills/service.test.ts:54 | #2 new Date() used only in log | pin with vi.setSystemTime or ignore |

## Fix snippets
### CRITICAL · service.test.ts:34
```ts
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
// inside the test replace:
//   setTimeout(() => done(), 1_000)
// with:
vi.advanceTimersByTime(1_000);
```
### CRITICAL · service.test.ts:71
```ts
let app: FastifyInstance;
beforeAll(async () => { app = await buildApp({ ... }); });
afterAll(async () => { await app.close(); });
```

## Verdict
MERGE BLOCKED — 2 CRITICAL, 2 WARNING, 1 INFO
Blockers:
  server/src/modules/skills/service.test.ts:34 — real timer in hermetic test
  server/src/modules/skills/service.test.ts:71 — buildApp() never closed (run-reaper leak)
```

See [`examples.md`](examples.md) for a walked-through sample run and the hermetic-vs-integration edge cases.

## Non-goals

- **Not a retry runner.** The skill does NOT run the tests 10× to "detect" flakiness — that's expensive and unreliable. It reads the code and flags the known patterns that cause flakes. A clean verdict is necessary, not sufficient.
- **Not a style tool.** Awkward test names, unused helpers, long `describe` bodies → out of scope.
- **Not a coverage tool.** Use `uncovered-branches` for branch counters and `edge-cases` for semantic input coverage.
- **Not a mock quality tool.** Use `over-mocking` for mock sprawl / tautological assertions.
- **Not an architecture review.** Pair with `pr-self-review` for that.
- **Does not open the PR.** On a clean verdict, hand control back to the user.

## Pairs with

- [`pr-self-review`](../pr-self-review/SKILL.md) — the parent pre-PR gate; routes test-touching diffs through this skill as a sub-check.
- [`uncovered-branches`](../uncovered-branches/SKILL.md) — syntactic coverage. Flakiness + coverage together are the two sides of "will this test keep working?".
- [`edge-cases`](../edge-cases/SKILL.md) — semantic coverage. A test that *has* all the edge cases but is flaky still ships a regression.
- [`over-mocking`](../over-mocking/SKILL.md) — a tautological test is often ALSO a flaky test (mock timing). Run both when the file has `vi.mock(` ≥ 3.
- [`react-testing-library`](../react-testing-library/SKILL.md) — on the client, Signals 3 / 12 are RTL misuse: this skill flags the symptom, that skill fixes the pattern.
