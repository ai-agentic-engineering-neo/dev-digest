---
name: unit-testing
description: "Rules for hermetic unit tests (*.test.ts / *.test.tsx, never *.it.test.ts) in DevDigest server/, reviewer-core/ and client/: fixed clock, cleanup after every test, mock only I/O boundaries, LLM through a fake provider, no snapshots of dynamic output, an expected-behaviour comment directly above every assertion. Use when writing, extending or reviewing a unit test."
---

# Unit Testing

Rules for plain `*.test.ts(x)` files: hermetic unit tests. They run with no Docker, no network and
no real clock. Integration tests (`*.it.test.ts`, real Postgres) follow different rules and are out
of scope here.

## 1. Real clock

Tests should exercise the code the way production does, so use the real clock.

- Call `Date.now()` / `new Date()` directly to build test dates relative to the current time.
- Do not use `vi.useFakeTimers()`; for retries and backoff, simply `await` the real delay.
- Assert that two `randomUUID()` calls return different ids.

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
