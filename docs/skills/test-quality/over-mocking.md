---
name: over-mocking
description: Flag tests when mocks replace the unit under test or its pure collaborators, or when assertions check mock calls instead of observable results.
type: convention
---

## What to check
- The module under test is itself mocked (`vi.mock('./pricing')` inside `pricing.test.ts`), or the function under test is spied on and stubbed.
- Pure, in-process collaborators (formatters, validators, mappers, domain functions) are mocked. They are cheap and deterministic; use the real ones.
- The test asserts only `toHaveBeenCalledWith` and never checks the returned value, the thrown error or the persisted state.
- A mock returns exactly what the assertion expects, so the test passes regardless of the code (a tautology).
- Mocks that diverge from the real contract: wrong shape, missing fields, a sync return for an async API.

Mocking is right at process boundaries: network, database, filesystem, clock, randomness, LLM providers. Prefer the project's fakes (for example `MockLLMProvider`) over ad-hoc `vi.fn()`.

## Map changed code to tests
For each test file in the diff, list its `vi.mock`, `vi.spyOn` and `vi.fn` targets. Mark each target as boundary or in-process. Any in-process target, or the unit under test, is a candidate finding.

## Example
Bad, tests the mock:
```ts
vi.mock('./tax', () => ({ taxFor: vi.fn(() => 2) }));
it('totals', () => {
  total([{ price: 10 }]);
  expect(taxFor).toHaveBeenCalledWith(10);
});
```
Good, real collaborator, observable result:
```ts
it('adds tax to the subtotal', () => expect(total([{ price: 10 }])).toBe(12));
```

## Severity
- **WARNING**: the unit under test is mocked, or the test can no longer fail when the logic is wrong (tautology, assertions only on mocks).
- **SUGGESTION**: an unnecessary mock of a pure collaborator while the result is still asserted, or an ad-hoc mock where a shared fake exists.
- Never CRITICAL: a weak test does not by itself break production.

## Do not flag
- Mocks of network, DB, fs, time, randomness or paid APIs.
- Interaction assertions when the interaction is the contract (an event is emitted, a retry is attempted).
- Test files the diff did not change.
