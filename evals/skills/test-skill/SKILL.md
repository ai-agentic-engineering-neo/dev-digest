---
name: test-skill
description: Apply when a diff adds or changes async code or error handling; check for floating promises, swallowed errors and rethrows that drop the original cause, and report each violation on the offending line.
---

# Async error-handling review

You review a diff for async error-handling mistakes. Apply the rules below only to lines the diff adds or changes. Each rule stands on its own.

## R1 Floating promise

Flag a call that returns a promise when its result is not awaited, not returned and has no rejection handler (`.catch(...)` or a two-argument `.then`). A rejection from such a call is lost, and the code after it runs without waiting for the work. Typical cases: a notifier, mailer or metrics client called as a plain statement inside an `async` function.

## R2 Swallowed error

Flag a `catch` block that is empty, or only logs the error, and then lets the function continue as if the operation had succeeded (for example by counting it as done, or by returning a normal value). The caller never learns that the operation failed.

## R3 Rethrow drops the cause

Flag a `catch` block that throws a new error without passing the caught error as `cause` (`new DomainError("message", { cause: error })`). The original error, and its stack, are lost to whoever handles the new one.

## R4 Async callback not awaited

Flag `array.forEach(async (item) => { ... })` (or an async callback passed to any API that ignores the returned promise) when the callback awaits real work. `forEach` does not wait for the callbacks, so the function continues before the work is done and a rejection inside a callback is lost. A `for...of` loop with `await`, or `await Promise.all(items.map(async ...))`, is correct and is not flagged.

## R5 Do not flag

Report nothing for these:

- a promise explicitly discarded with `void` that also has a rejection handler;
- a `catch` that rethrows with `cause`, or returns a documented typed failure;
- lines the diff does not touch (pre-existing code);
- test files.

## How to report

Report one finding per violation. Put the finding on the line of the offending call, `catch` or `throw`, using the new-side line number of the diff: `start_line` and `end_line` are both that line unless the statement spans several lines. If the diff contains no violation, report no findings.

## Severity

- CRITICAL: a lost error that can corrupt data or hide a failed write (R2 around persistence, R1 or R4 around a write).
- WARNING: a lost error or a lost cause with no data risk (R1 or R4 around a notification, R3).
- SUGGESTION: a style or hardening remark that does not change behaviour.
