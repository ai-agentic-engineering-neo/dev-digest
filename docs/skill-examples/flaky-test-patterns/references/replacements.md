# Deterministic replacements

| Flaky pattern | Replacement |
|---|---|
| `await sleep(100)` before an assertion | `await vi.waitFor(() => expect(...))` or await the promise the code returns |
| `Date.now()` in code under test | inject a `now: () => number` dependency; `vi.useFakeTimers().setSystemTime(...)` |
| `setInterval` polling | `vi.advanceTimersByTimeAsync(ms)` with fake timers |
| `randomUUID()` in an asserted value | inject an id generator; assert with `expect.any(String)` |
| unsorted query result | add `ORDER BY` in the code, or sort before `toEqual` |
| shared module state | build fresh state in `beforeEach`; `vi.resetModules()` when module state is the point |
| real HTTP | `MockGitHubClient` / `MockLLMProvider` from `src/adapters/mocks.ts` |
