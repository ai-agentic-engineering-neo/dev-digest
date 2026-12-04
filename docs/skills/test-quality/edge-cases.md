---
name: edge-cases
description: Flag tests for changed code when they skip boundary inputs the code clearly handles or mishandles, such as empty, zero, negative, null, max-size or exact-threshold values.
type: rubric
---

## What to check
For each function changed in the diff, derive its boundaries from the code itself, then look for a test at each one:
- Collections: empty array/string/map, a single element, duplicates.
- Numbers: `0`, negative, exactly on a comparison threshold (`>=` vs `>`), non-integer, `NaN`.
- Optional values: `undefined`, `null`, missing object keys.
- Time and dates: the exact expiry instant, end of month, timezone offsets.
- Size limits: exactly at the limit and one past it.
- Strings: whitespace only, unicode, case differences when comparisons are case-sensitive.

## Map changed code to tests
1. Read each comparison and guard in the changed code; each one defines a boundary.
2. Find the tests for that function in the diff and list their inputs.
3. A boundary is missing when no test input sits on it or immediately beside it.

## Example
```ts
export const isExpired = (exp: Date, now: Date) => now > exp;
```
Bad, far from the boundary:
```ts
it('expired', () => expect(isExpired(d('2020-01-01'), d('2030-01-01'))).toBe(true));
```
Good, pins the threshold:
```ts
it('is still valid at the exact expiry instant', () =>
  expect(isExpired(d('2030-01-01T00:00Z'), d('2030-01-01T00:00Z'))).toBe(false));
it('expires one ms later', () =>
  expect(isExpired(d('2030-01-01T00:00Z'), d('2030-01-01T00:00:00.001Z'))).toBe(true));
```

## Severity
- **CRITICAL**: the code visibly mishandles the boundary (for example, an off-by-one in a money or permission check) and no test catches it.
- **WARNING**: a boundary the code handles explicitly (a guard, a clamp, a threshold) has no test.
- **SUGGESTION**: a plausible extra case (unicode, very large input) the code does not single out.

## Do not flag
- Boundaries for inputs the type system already rules out.
- Edge cases of unchanged code.
- Lists of generic edge cases with no link to a comparison or guard in the diff.
- The same missing boundary twice; one finding per function and boundary.
