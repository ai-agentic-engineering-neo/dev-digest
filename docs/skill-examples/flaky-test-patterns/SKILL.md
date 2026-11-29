---
name: flaky-test-patterns
description: Flag a test when its result can change between runs without a code change, because it depends on timing, the clock, randomness, test order, shared state or the network.
type: convention
---

#### Rule
A test must give the same result on every run, on a slow CI machine, alone or in
any order. Report each new or changed test line that makes the result depend on
something the test does not control.

#### Flag
- **Real sleeps as synchronization**
```ts
service.startRun(id);
await new Promise((r) => setTimeout(r, 200)); // hope it finished
expect(await repo.status(id)).toBe('done');
```
  Suggest awaiting the returned promise or an idle hook, `vi.waitFor` with an
  assertion, or `vi.useFakeTimers()` with `vi.advanceTimersByTimeAsync()`.
- **Wall clock**: `Date.now()` / `new Date()` compared with fixed values, "within
  N ms" duration assertions, fixtures that expire on a real date, results that
  depend on the time zone. Suggest `vi.setSystemTime()` or an injected clock.
- **Randomness**: `Math.random()`, random ports or data that decide the outcome.
- **Order**: assertions on the order of rows from a query without `ORDER BY`, of
  object keys built concurrently, or of `Promise` completion.
- **Shared state**: a test that relies on data created by an earlier test; module
  level variables, `process.env`, fake timers, spies or global mocks changed and
  not restored in `afterEach`; two files writing the same path or table row.
- **Real network**: calls to external hosts, fixed port numbers.
- **Unawaited work**: a missing `await` before `expect(...).rejects` or
  `.resolves`, floating promises that finish after the test ends.
- **Hiding flakiness**: added `retry`, a much larger timeout, or `it.skip` instead
  of a fix.

#### Do not flag
- `setTimeout` under fake timers.
- A bounded poll that asserts a condition and fails with a clear timeout.
- Random identifiers used only to isolate data, never asserted on.
- Generous timeouts on container startup in `beforeAll`.
- Local servers listening on port `0`.

#### Severity
- `CRITICAL`: the flaky test is the only check of a money, permission or
  data-writing path, so a red run will be ignored or retried.
- `WARNING`: any other source of nondeterminism.
- `SUGGESTION`: fragile style that is deterministic today.

#### In the finding
Cite the exact lines, name the source of nondeterminism, describe the run in which
it fails, and give the deterministic replacement.
