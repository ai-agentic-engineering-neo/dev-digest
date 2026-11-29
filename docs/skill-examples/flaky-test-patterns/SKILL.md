---
name: flaky-test-patterns
description: Use on every PR that adds or edits tests. Flag tests whose result depends on time, ordering, randomness, shared state or the network, and name the deterministic replacement.
metadata:
  type: rubric
  version: "1.0.0"
---

# Flaky test patterns

A flaky test passes and fails on the same code. Each one costs a re-run, then
trust in the suite. Flag the pattern in the diff, not a hunch.

## Flag (WARNING)
- **Real time.** `setTimeout` / `sleep` used to "wait for" async work; assertions on
  `Date.now()` or `new Date()` without `vi.useFakeTimers()` / an injected clock.
- **Ordering.** A test that depends on another test running first, on object key
  order, on `Promise.all` result timing, or on unsorted DB rows (`SELECT` without
  `ORDER BY` asserted with `toEqual([...])`).
- **Randomness.** `Math.random`, `randomUUID`, faker without a fixed seed, when the
  value reaches an assertion or a snapshot.
- **Shared state.** Module-level variables, singletons, env vars or a DB/table that
  one test mutates and the next reads; missing reset in `afterEach`.
- **Network / fs.** Real HTTP, DNS, ports or the user's home directory in a unit test.
- **Timeouts as a fix.** A raised `testTimeout` / retry count added in the same diff
  as a new async test.

For each finding, give the deterministic replacement (fake timers, injected clock,
fixed seed, explicit sort, per-test fixture). The catalog in the reference below
lists the common ones.
