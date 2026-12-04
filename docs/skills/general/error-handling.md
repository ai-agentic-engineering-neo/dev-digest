---
name: error-handling
description: Flag changed code when errors are swallowed, logged and ignored, rethrown without context, or leave state half-updated.
type: convention
---

## What to check
- Empty `catch {}` or `catch (e) { console.log(e) }` that continues as if nothing failed.
- Promises without `await`/`.catch` (floating promises) in request handlers and jobs.
- `try` blocks wrapping too much, so one failure hides another.
- Multi-step writes (delete then insert, update two tables) without a transaction — a mid-way failure leaves partial state.
- Errors converted to generic 500s or `null` returns that callers can't tell apart from "not found".
- User-facing messages that leak internals (stack traces, SQL, file paths).

## How to decide
- Ask: if this line throws, what does the user see and what state is left behind? Report when the answer is "nothing" or "inconsistent".
- Prefer the project's error types (`NotFoundError`, `ConflictError`) over ad-hoc status codes.

## Example
```ts
// Bad: link table emptied if the insert fails
await db.delete(agentSkills).where(eq(agentSkills.agentId, id));
await db.insert(agentSkills).values(rows);
// Good: one transaction
await db.transaction(async (tx) => { /* delete + insert */ });
```

## Severity
- **WARNING**: swallowed errors on writes, partial-state risks, floating promises in handlers.
- **SUGGESTION**: missing context on rethrow, overly broad `try`.

## Do not flag
- Deliberate best-effort paths that are commented as such (telemetry, cache warm-up).
