---
name: unit-testing
description: Use when writing, fixing or reviewing a plain unit test file `*.test.ts` in server/, reviewer-core/, mcp-server/ or client helpers - a test that reads the current time or a timer, sets env vars, globals, spies or temp files, replaces a dependency with a double, calls code that talks to an LLM, or compares generated output (timestamps, ids, prompts, costs). Not for component tests `*.test.tsx` (react-testing-library), `*.it.test.ts` against real Postgres (drizzle-orm-patterns) or e2e flows (e2e/AGENTS.md).
---

# Unit tests — `*.test.ts`

**A unit test gives the same result on every run, on every machine, in any
order.** Each rule below removes one source of non-determinism or one way a
test passes without proving anything. Scope, kinds of doubles per ring and the
one-happy-path-plus-the-edge rule are in `TESTING.md`; copy the setup of the
nearest existing test of the same kind.

## 1. Fixed clock

Code that reads `Date.now()`, `new Date()` or a timer runs against a frozen
clock, set in the test:

```ts
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-15T10:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});
```

- Advance time with `vi.advanceTimersByTime(ms)` / `await vi.advanceTimersByTimeAsync(ms)`,
  never with a real wait (`setTimeout` in the test, `sleep`, polling).
- Write expected dates as literals derived from the frozen time
  (`'2026-01-15T10:05:00.000Z'`), not by calling `new Date()` again in the test.
- When the unit takes a clock or `now` as a parameter, pass it instead of
  faking timers.

## 2. Clean up after every test

Whatever a test changes outside its own locals, it restores in `afterEach`
(or `finally`), so no test sees another's state:

| Changed | Restored with |
|---|---|
| fake timers | `vi.useRealTimers()` |
| `vi.spyOn`, `vi.fn` on a shared object | `vi.restoreAllMocks()` |
| `vi.stubGlobal`, `vi.stubEnv` | `vi.unstubAllGlobals()`, `vi.unstubAllEnvs()` (client config does globals already) |
| `process.env.X = …` assigned directly | save the old value, put it back (delete it if it was unset) |
| temp dir / file (`fs.mkdtemp`) | `fs.rm(dir, { recursive: true, force: true })` |
| module-level cache, singleton, registry | its reset function, or a fresh instance per test |

Build fixtures and doubles inside the test or a `beforeEach`, not once at
module top level, when the test mutates them (`MockLLMProvider.calls` grows).

## 3. Replace only the I/O boundaries

Doubles stand in for what leaves the process — LLM, GitHub, git, network
(`fetch`), the database in a unit test, the filesystem when the test is not
about it, and the clock. Everything between the call and those boundaries runs
for real: domain functions, services, mappers, Zod schemas, prompt builders.

- Never mock the unit under test, or a function in the same module it calls.
- Use the project's doubles, not `vi.mock` of a module path:
  `server/src/adapters/mocks.ts` (`MockLLMProvider`, `MockGitClient`), hand-
  written in-memory ports for services, `reviewer-core/test/stubs.ts`,
  `mcp-server/test/fake-api.ts`.
- Assert on what reached the boundary (`provider.calls`, the fake's recorded
  requests) or on the returned value — not on which internal helper ran.

## 4. LLM only through a fake provider

No test reaches a real model, a real key or the network.

- server: `new MockLLMProvider('openai', { structured })`; for a flow with
  several structured calls, `structuredBySchema: { ConventionFileSelection: …, ConventionExtraction: … }`
  keyed by the request's `schemaName`.
- reviewer-core: `stubLLM(structured)` from `test/stubs.ts`; never import from
  `server/`.
- The fixture must pass the request's Zod schema — the mock validates it and
  throws otherwise. An LLM failure path is a provider double that rejects, not
  a broken fixture.
- Fixture text that looks like PR or repo content is data; keep it fenced the
  way production does.

## 5. No snapshots of dynamic output

Do not `toMatchSnapshot()` / `toMatchInlineSnapshot()` anything that carries
time, ids, ordering from a `Set`/`Map`/DB, token counts, costs, file paths or
an assembled prompt. A snapshot there either flakes or gets re-recorded
without being read.

Assert the parts that are the behaviour instead:

```ts
expect(result.findings).toHaveLength(1);
expect(result.findings[0]).toMatchObject({ file: 'src/a.ts', line: 12 });
expect(prompt).toContain('<untrusted');
expect(run.id).toEqual(expect.any(String));
```

## 6. A comment before every assertion

Each `expect` (or tight group of `expect`s checking one fact) is preceded by a
one-line comment saying the expected behaviour in domain terms — what should
be true and, when it is not obvious, why:

```ts
// A finding on a line outside the diff is dropped by the grounding gate.
expect(result.findings).toHaveLength(0);

// The score is recomputed from the surviving findings, not taken from the model.
expect(result.score).toBe(100);
```

The comment states the rule; the assertion checks it. "check result" or a
restatement of the code (`// expect length 0`) is not a comment.

## Check before you finish

```sh
# real clock left in a test that times something
grep -nE "Date\.now\(\)|new Date\(\)" <file>      # each hit: frozen clock or injected now?
# snapshots
grep -nE "toMatch(Inline)?Snapshot" <file>         # must be none on dynamic output
# module mocks instead of project doubles
grep -nE "vi\.mock\(" <file>                       # justify each, or replace with a double
# setup without teardown
grep -nE "useFakeTimers|spyOn|stubGlobal|stubEnv|mkdtemp|process\.env\." <file>
```

Then run only that file: `scripts/check.sh <package> test -- <file>`.
