---
name: over-mocking
description: "Detects tests in the current diff that mock so much of the system under test that assertions only verify the mocks themselves (tautological tests). AST-walks *.test.ts(x) files for vi.mock / vi.fn / vi.spyOn / vi.mocked, counts mocked modules per describe block, classifies each expect() as behavioral vs tautological, and flags smells: ≥3 mocked modules with zero behavioral assertions, domain mocking domain (onion violation), mocking a repo together with the DB driver, mocking child React components, mocking groundFindings / assemblePrompt / LocalNoAuthProvider. Pairs with pr-self-review and uncovered-branches — run before opening a pull request, or whenever the user asks about mock sprawl, tautological tests, or whether a test actually proves anything. BLOCKS when a CRITICAL smell is found. Trigger terms: over-mocking, too many mocks, mock sprawl, tautological test, am I mocking too much, test only asserts on mocks, mock the repo not the db, mock the port not the adapter."
metadata:
  tags: workflow, testing, vitest, mocks, test-quality, pre-pr, severity-gate, devdigest
---

# Over-Mocking — DevDigest

A pre-PR check that answers one question: **when this test passes, has anything real actually been verified?**

A test that mocks the repository, the model adapter, and the grounding service, then asserts `expect(repo.save).toHaveBeenCalled()`, proves only that the test configured its mocks correctly. The code under test is a middleman — the test tests the middleman's paperwork, not its decisions.

This skill flags that pattern. It composes cleanly with:
- `pr-self-review` — the review harness.
- `uncovered-branches` — *is the branch tested?*
- `over-mocking` — *does the test actually prove anything?*

Invoke explicitly. Not a git hook.

## When to use

Load this skill when the diff contains any `*.test.ts` / `*.test.tsx` under `server/test/`, `reviewer-core/test/`, or colocated under `client/src/**`. Also load when the user says *"am I mocking too much?"*, *"tautological tests?"*, *"mock sprawl"*, *"should I mock this?"*.

Skip for:
- Diffs with no test file changes.
- `e2e/**` — those use real browsers, mocking is a different conversation.
- Pure fixture / snapshot additions.
- Documentation-only test-file edits (renaming a `describe` label).

## Core principle

**Mocks exist to isolate the system under test from the world, not from itself.** Good mock boundaries live at the adapter seam — network, filesystem, Postgres, the LLM. Bad mock boundaries live *inside* the domain, replacing collaborators that the code under test *is supposed to orchestrate*.

Mocking is not banned. Mocking the wrong thing is.

## Step 1 — Detect scope

```sh
git diff --name-only --diff-filter=ACMR origin/main...HEAD   # committed vs main
git diff --name-only --diff-filter=ACMR HEAD                 # uncommitted vs HEAD
git status --porcelain                                        # untracked fallback
```

Filter to `*.test.ts` / `*.test.tsx`. Exclude anything under `node_modules/`, `server/clones/` (vendored sample clones), and `*.d.ts`.

Bucket per package:
| Bucket | Path |
|---|---|
| server | `server/test/**` |
| reviewer-core | `reviewer-core/test/**` |
| client | `client/src/**/*.test.tsx` (colocated) |

Empty result → emit `NO TEST FILES IN DIFF` and exit.

## Step 2 — Mock census per test file

Parse each test file with the TypeScript compiler API. For each `describe` block (or the file top level if there is none), collect:

| Signal | AST shape |
|---|---|
| **Hoisted module mock** | `vi.mock('<path>', ...)` call |
| **Local fn mock** | `const x = vi.fn()` / `vi.fn().mockReturnValue(...)` |
| **Spy** | `vi.spyOn(obj, 'method')` |
| **Typed mock access** | `vi.mocked(x)` |
| **Manual stub via arg** | object literals passed into a factory whose shape matches a port type (`{ save: vi.fn(), findById: vi.fn() }`) — detect by: all properties are `vi.fn()` and the variable name ends in `Repo`, `Service`, `Adapter`, `Port`, `Client` |

Record for each `describe`:
- `mockedModules: string[]` — the `vi.mock` targets.
- `mockedCollaborators: string[]` — manual stubs matching the port shape.
- `totalMocks = mockedModules.length + mockedCollaborators.length`.

## Step 3 — Assertion census

For each `it` block, walk `expect(...).<matcher>(...)` and classify:

### Tautological matchers (verify the mock, not the code)
- `toHaveBeenCalled`, `toHaveBeenCalledTimes`, `toHaveBeenCalledWith`, `toHaveBeenLastCalledWith`, `toHaveBeenNthCalledWith` — when the receiver is a `vi.fn()` / `vi.mocked(...)` / spy.
- `expect(mock.mock.calls[...]).toEqual(...)` — same idea, uglier.
- `toReturn*` on a `vi.fn()` whose return value was set by the same test.

### Behavioral matchers (verify real output)
- Any assertion on the return value of the system under test.
- `toEqual` / `toMatchObject` on a value the code constructed (not a mock return).
- DOM assertions via RTL (`toBeInTheDocument`, `toHaveTextContent`, `toHaveAttribute`, `toBeVisible`, `toBeDisabled`).
- Thrown errors asserted with `rejects.toThrow` / `toThrow`.
- Database or filesystem state asserted after the act (integration tests — `*.it.test.ts` under `server/test/`).

### Boundary case
- `expect(fetchMock).toHaveBeenCalledWith('<expected URL>')` — tautological *unless* the URL is the thing under test (e.g., a URL-builder function). When in doubt, classify as tautological and let the user override.

Per `it`:
- `behavioralCount` = count of behavioral matchers.
- `tautologicalCount` = count of tautological matchers.

## Step 4 — Smell grading

Evaluate each `describe` + its `it` blocks against this table. Pick the highest severity that fires.

### CRITICAL — blocks PR
| Smell | Signal |
|---|---|
| **Tautological test** | For an `it`: `tautologicalCount ≥ 1` and `behavioralCount = 0` |
| **Grounding bypass mocked** | `vi.mock(...)` target resolves to `reviewer-core/src/grounding` or the symbol `groundFindings` is replaced with `vi.fn()` (defeats the grounding invariant from `AGENTS.md`) |
| **Injection guard mocked** | `vi.mock(...)` on `assemblePrompt` or a replacement that omits `INJECTION_GUARD` |
| **Model-adapter mocked AND grounding mocked** | both stubs present in the same `describe` under `reviewer-core/test/` — nothing real runs |
| **Mocking the system under test** | `vi.mock(...)` of the module that the test file is named after (e.g., `grounding.test.ts` mocks `grounding`) |

### HIGH — reported, not blocking
| Smell | Signal |
|---|---|
| **Mock sprawl** | `totalMocks ≥ 3` in a single `describe` and `behavioralCount` across its `it` blocks totals < 2 |
| **Repo + driver double-mock** | Same `describe` mocks a `*Repo` port **and** `drizzle-orm` / `postgres` / `pg` |
| **Domain mocks domain** | A `server/src/modules/<X>/**` test mocks a module inside `server/src/modules/<X>/**` — mock at the port seam (`server/src/modules/<X>/ports.ts` or shared `@devdigest/shared`), not inside the domain |
| **LocalNoAuthProvider mocked** | Only one real impl exists; swapping it hides auth-shape drift |
| **Child component mocked with internals asserted** | A React test replaces `<Child />` with `vi.fn()` / jest-mock and asserts on the child's props — test through the user-visible DOM instead (see `react-testing-library` skill) |

### MEDIUM
| Smell | Signal |
|---|---|
| **`global.fetch` mocked directly** | `vi.stubGlobal('fetch', ...)` or `global.fetch = vi.fn()` — prefer MSW in `client/` or the HTTP adapter port in `server/` |
| **Time mocked without `vi.useRealTimers` teardown** | `vi.useFakeTimers()` without an `afterEach` restoring real timers |
| **Mocking a Zod schema** | `vi.mock('.../schema')` — schemas are data, not behavior; import the real one |
| **`any`-typed mock** | `const x: any = vi.fn()` — breaks type-level safety for a short-term win |

### LOW
| Smell | Signal |
|---|---|
| **Single `vi.fn()` with only `toHaveBeenCalled`** | And no behavioral matcher — minor, possibly legitimate (fire-and-forget hooks). Flag for visibility only |

Resolution: when a smell straddles two tiers, pick the higher.

## Step 5 — Suggest the right seam

For each flagged smell, propose the replacement. Don't rewrite the test; propose it inline.

| Smell | Suggested replacement |
|---|---|
| Tautological test | Replace `toHaveBeenCalledWith(x)` with `expect(result).toEqual(...)` on the SUT's return value. If the SUT returns nothing, question whether this function needs a test at all. |
| Repo + driver double-mock | Mock the **repo port** only (the interface exported from the module's `ports.ts`). Let the real repo implementation be exercised via an `*.it.test.ts` with Testcontainers Postgres (server already has `testcontainers` — see `server/package.json:46`). |
| Domain mocks domain | Move the collaborator to a port in `server/src/vendor/shared` or the module's `ports.ts`, inject it via the composition root (`server/src/platform/container.ts`), and swap it in the test with an in-memory fake, not `vi.mock`. |
| `global.fetch` mocked | **client**: MSW handler. **server**: inject an `HttpClient` port and pass a fake. |
| Child component mocked | Render the real child; assert on user-visible output. Only mock a child when it has an unavoidable side-effect (portal, animation, canvas). |
| Grounding / injection guard mocked | Delete the mock. Use a real fixture input that triggers the branch you're testing — those guards are the point of the system. |

## Step 6 — Verdict & merge gate

- `MOCKING BLOCKED` — any CRITICAL smell. Refuse PR-ready. State the exact `file:line` and which rule fired.
- `READY — WITH MOCK SMELLS` — ≥ 1 HIGH, zero CRITICAL. Proceed on request; surface the HIGH list.
- `READY` — only MEDIUM / LOW / clean.

Override: user must say *"accept the mock smell"*, *"proceed anyway"*, or *"will refactor in follow-up #<link>"*. Record the override verbatim in the final message.

## Step 7 — Report format

One Markdown block, skimmable.

```
# Over-Mocking — <branch> vs main

## Scope
- Test files scanned: 4
  - server/test/reviews-helpers.test.ts
  - server/test/grounding.test.ts
  - client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.test.tsx
  - client/src/app/agents/[id]/_components/AgentEditor/AgentEditor.test.tsx

## Findings
| Severity | File:Line | Describe → It | Smell | Suggested seam |
| CRITICAL | server/test/reviews-helpers.test.ts:42 | "runReview" → "persists the review" | Tautological: 3 mocks, 0 behavioral asserts | Assert on returned Review entity, not repo.save calls |
| CRITICAL | server/test/grounding.test.ts:18 | "ground" → "drops ungrounded findings" | Grounding bypass mocked | Delete vi.mock('../src/grounding'); use a real diff fixture |
| HIGH     | server/test/reviews-helpers.test.ts:42 | same | Repo + Drizzle double-mock | Mock the ReviewRepo port, add a Testcontainers .it.test for the real repo |
| MEDIUM   | client/.../FindingsPanel.test.tsx:31 | "renders" → "shows findings" | Child <FindingCard /> mocked | Render real FindingCard; assert on screen.getByText(finding.message) |

## Mock census
| File | describe | Mocked modules | Mocked collaborators | Behavioral asserts |
| server/test/reviews-helpers.test.ts | runReview | 2 | 1 | 0 |
| ... |

## Verdict
MOCKING BLOCKED — 2 CRITICAL, 1 HIGH, 1 MEDIUM
Blocker: server/test/reviews-helpers.test.ts:42 — tautological test
```

See [`examples.md`](examples.md) for a filled-in sample, the tautological-vs-behavioral boundary cases, and the Testcontainers rewrite pattern.

## Non-goals

- **Not an anti-mock crusade.** Mocking the model adapter, the filesystem, time, random, and `fetch` at the adapter seam is correct. The skill flags *patterns*, not individual `vi.fn()` calls.
- **Not a test writer.** Skeletons and seams are suggestions; nothing is written to disk.
- **Not a coverage tool.** Pair with `uncovered-branches` for that.
- **Not a snapshot-test linter.** Snapshot critiques are out of scope.
- **Does not run tests.** Pure static analysis of the test files + their imports. CI owns actual execution.
- **Does not open the PR.** Hand control back on a clean verdict.
