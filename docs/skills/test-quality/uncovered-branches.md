---
name: uncovered-branches
description: Flag changed code when a new or modified branch, guard, early return or error path has no test in the diff that drives execution into it.
type: rubric
---

## What to check
- Every `if`/`else`, `switch` case, ternary, `??`/`||` fallback, early `return` and `throw` added or changed in the diff.
- `catch` blocks and rejected-promise paths (`.catch`, `try/await`).
- A test "covers" a branch only if its input actually takes that branch AND it asserts the branch's outcome (return value, thrown error, side effect). Executing a line without asserting it is not coverage.

## Map changed code to tests
1. List the branches in each changed source file.
2. Find its tests in the diff: same basename with `.test.ts`/`.spec.ts`, or a test that imports the module.
3. For each branch, name the test input that reaches it. No such input means the branch is uncovered.
4. If the diff contains no test file for a changed module, report the module once (not once per branch).

## Example
```ts
export function parseLimit(raw?: string): number {
  if (raw === undefined) return 20;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new RangeError('limit');
  return Math.min(n, 100);
}
```
Bad, happy path only:
```ts
it('parses', () => expect(parseLimit('10')).toBe(10));
```
Good, one case per branch:
```ts
it.each([[undefined, 20], ['500', 100]])('%s -> %s', (raw, out) =>
  expect(parseLimit(raw)).toBe(out));
it('rejects non-integers', () => expect(() => parseLimit('1.5')).toThrow(RangeError));
```

## Severity
- **CRITICAL**: an untested branch guards auth, money, data deletion or persistence, and a wrong result would ship silently.
- **WARNING**: an untested error path, validation branch or fallback in normal business logic.
- **SUGGESTION**: an untested trivial branch (logging, default label, defensive `?.`).

## Do not flag
- Branches the diff did not touch.
- Type-only code, re-exports, constants, generated files.
- Branches already exercised by a test visible in the diff, even if named differently.
- Coverage-percentage targets. Report a concrete branch and the input that would reach it.
