---
name: flaky-tests
description: Flag tests in the diff when their outcome can change between runs because of real time, timers, randomness, ordering, shared state or unawaited async work.
type: custom
---

## What to check
- Real clock: `Date.now()`, `new Date()` or `performance.now()` in the code or the assertion without `vi.useFakeTimers()` / `vi.setSystemTime()`.
- Real waiting: `setTimeout` or `sleep(…)` used to "let things settle"; assertions on elapsed time.
- Randomness: `Math.random()`, `crypto.randomUUID()` or faker values without a fixed seed, asserted on directly.
- Async leaks: a promise that is not awaited or returned; `expect(…).rejects` without `await`; a `forEach` with an async callback.
- Order dependence: relying on `Object.keys`, `Set`, DB row or `Promise.all` completion order without sorting; tests that pass only after a previous test.
- Shared state: module-level variables, singletons, `process.env` or mocks mutated without reset in `afterEach` (`vi.restoreAllMocks()`, `vi.useRealTimers()`).
- Real network, ports or filesystem paths in a unit test.

## Map changed code to tests
Scan each added or changed test, plus the setup it relies on (`beforeEach`, helpers). If the changed source reads time or randomness, check that its tests control it.

## Example
Bad, depends on wall-clock speed:
```ts
it('expires the cache', async () => {
  cache.set('k', 1, { ttlMs: 50 });
  await new Promise((r) => setTimeout(r, 60));
  expect(cache.get('k')).toBeUndefined();
});
```
Good, deterministic:
```ts
it('expires the cache', () => {
  vi.useFakeTimers();
  cache.set('k', 1, { ttlMs: 50 });
  vi.advanceTimersByTime(51);
  expect(cache.get('k')).toBeUndefined();
});
afterEach(() => vi.useRealTimers());
```

## Severity
- **WARNING**: a nondeterministic source decides pass or fail (real sleep, unseeded randomness, unawaited assertion, order dependence).
- **SUGGESTION**: a missing reset that could leak into other tests, or real time used only in a log or label.
- Never CRITICAL: flakiness hurts CI trust, not production behaviour.

## Do not flag
- Integration tests that deliberately use testcontainers or real I/O and are named `*.it.test.ts`.
- Time or randomness that the test never asserts on.
- Unchanged tests.
