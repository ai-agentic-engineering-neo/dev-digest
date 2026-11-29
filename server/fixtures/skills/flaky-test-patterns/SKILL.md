---
name: flaky-test-patterns
description: Use when a PR adds or changes tests - flag test code that can pass or fail without any code change (real time and timers, sleeps, test order, real network, shared mutable state) and say how to make it deterministic.
type: custom
allowed-tools: Read, Grep, Bash(./scripts/check-flaky.sh)
---

A flaky test passes or fails without any change to the code. Check every test this PR adds or changes for the patterns below. Report each occurrence once, category `test`, citing the line in the test file.

**Real time and timers**
- `setTimeout` / `sleep` / `delay(…)` used to "wait for" async work instead of awaiting the promise or event. WARNING.
- A promise the test starts but never awaits (a call to an async function without `await` or `return`), then asserts on its effects. WARNING.
- `Date.now()`, `new Date()` or `performance.now()` inside the test or in the code it runs, when the outcome depends on the value: day boundaries, windows, expiry, "older than N days". Fix: inject the clock (`now` parameter) or use `vi.useFakeTimers()` + `vi.setSystemTime(…)`. WARNING when a boundary is involved, SUGGESTION otherwise.
- Timer-driven code (debounce, retry with backoff, polling) tested with real timers. Fix: fake timers and `vi.advanceTimersByTimeAsync`.

**Order and shared state**
- Tests that depend on running in file order, or on state left by an earlier test: module-level variables, singletons, caches, a shared DB row, environment variables. WARNING.
- Mocks or spies not restored (`vi.restoreAllMocks` / `afterEach` missing) so one test changes another. SUGGESTION.
- Assertions on the order of results the code does not guarantee (`Promise.all` side effects, unordered queries, object key order from a `Map`/`Set` built concurrently). WARNING.

**Network and the outside world**
- Real HTTP, DNS, third-party APIs or a shared remote service in a unit test. WARNING. Fix: a fake at the boundary (injected client, `msw`, a stub gateway).
- Real filesystem paths outside a temp dir, fixed ports, or the machine's time zone and locale. SUGGESTION, WARNING when the assertion depends on them.

**Randomness**
- `Math.random()`, random ids or shuffled input without a fixed seed when the assertion depends on the value. SUGGESTION.

**How to report**
- Title: "Flaky test: <pattern>". Rationale: the concrete way it fails (slow CI machine, other test running first, a run near midnight). Suggestion: the deterministic replacement.
- Do not flag `setTimeout` that is under fake timers, or a sleep in code that is not a test.
