---
name: unit-testing
description: "Rules for hermetic unit tests (*.test.ts / *.test.tsx, never *.it.test.ts) in DevDigest server/, reviewer-core/ and client/: fixed clock, cleanup after every test, mock only I/O boundaries, LLM through a fake provider, no snapshots of dynamic output, an expected-behaviour comment directly above every assertion. Use when writing, extending or reviewing a unit test."
---

# Unit Testing

Rules for plain `*.test.ts(x)` files: hermetic unit tests. They run with no Docker, no network and
no real clock. Integration tests (`*.it.test.ts`, real Postgres) follow different rules and are out
of scope here.

## 1. Fixed clock

A test that reads the real clock passes today and fails next month, so time is always pinned.

- Never call `Date.now()`, `new Date()` or `Math.random()` directly in a test file.
- Any time-dependent code runs under fake timers with a fixed date, set up in `beforeEach`:

  ```ts
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });
  ```

- Build test dates from that fixed date (`new Date('2026-01-01T00:00:00Z')`, a `NOW` constant), never
  from the real current time.
- For a time threshold, test both sides of it: exactly at the boundary and 1 ms before it. Move time
  with `vi.advanceTimersByTime` / `vi.setSystemTime`, not by waiting.
- Code that sleeps, retries or backs off is driven with `await vi.advanceTimersByTimeAsync(ms)` (or
  `vi.runAllTimersAsync()`), never by really waiting.
- Random ids must not decide a test's result. Either pin them —
  `vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValueOnce('id-1').mockReturnValueOnce('id-2')` — or match
  them loosely with `expect.any(String)`. Do not assert that two real `randomUUID()` calls differ.

## 2. Cleanup after every test

- Fake timers are always undone in `afterEach`:

  ```ts
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  ```

- Every other opened resource (spy, stubbed global, rendered component) is also undone in `afterEach`
  (`vi.restoreAllMocks()`, `vi.unstubAllGlobals()`). Use `afterAll` only for things opened in
  `beforeAll`.
- No state leaks between tests. Each test must pass when run alone and in any order.

## 3. Mock only I/O boundaries

- Prefer real objects. Replace only what crosses the process edge: network, DB connections, clock,
  file system, browser APIs, and adapters that are not implemented yet.
- Never mock the unit under test, and never mock pure domain logic it calls — call the real exported
  function.
- Replace a boundary in this order of preference: pass a fake through the function's parameter
  (`fetchFn`, `llm`, a repository), then `vi.stubGlobal('fetch', ...)` /
  `vi.spyOn(globalThis, 'fetch')`. Do not use `vi.mock(...)` on modules in hermetic unit tests: it
  replaces whole modules and easily swallows the code you meant to test.
- On the client, mock network / TanStack Query, the SSE `useRunEvents` stream and browser APIs, never
  the component itself.

## 4. LLM through a fake provider

- Write the fake against the `LLMProvider` interface, so the compiler catches drift:
  `class FakeLlmProvider implements LLMProvider { ... }` or `const llm: LLMProvider = { ... }`.
  Its `complete` returns canned strings. Never call a real model from a unit test.
- Assert on the **parsed structure** of the output (fields, types, counts), never on raw text or exact
  LLM-generated strings. To check the prompt, use `toContain(<input>)`, not an exact match.
- Prompt quality belongs in the eval harness (`evals/`), not in vitest.

## 5. No snapshots of dynamic output

- No `toMatchSnapshot()` or `toMatchInlineSnapshot()` for output that contains LLM text, timestamps
  or random ids.
- Use `toMatchObject()` with `expect.any(String)` / `expect.any(Number)` for the dynamic parts, or
  compare timestamps against the pinned clock.

## 6. Expected-behaviour comment directly above every assertion

The comment states the contract, so a reader (and a reviewer) can tell intent from whatever the
code does today. It only does that job when it sits next to the check it explains.

- Put the comment on the line **directly above** the `expect`. Setup code goes above the comment,
  not between the comment and the `expect`.
- Consecutive `expect` lines that check one contract may share one comment. When a test checks
  something different after an action (advancing the clock, a second call), that `expect` gets its
  own comment.

  ```ts
  it('evicts a cache entry once its TTL passes', () => {
    const cache = new TtlCache({ ttlMs: 60_000 });
    cache.set('k', 'v');
    // within the TTL the value is served
    expect(cache.get('k')).toBe('v');

    vi.advanceTimersByTime(60_000);
    // at the TTL the entry is gone
    expect(cache.get('k')).toBeUndefined();
  });
  ```

- If the contract is unclear, write `// TODO: contract unclear — skipping assertion` instead of
  asserting current behaviour.
- If the test exposes a suspected bug, leave `// TODO: suspected bug — <description>` and do not fix
  production code.
