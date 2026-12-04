---
name: authz-gaps
description: Flag new or changed endpoints and queries when they act on a resource by id without checking that the caller's workspace or user owns it.
type: security
---

## What to check
- New routes (`GET/PUT/DELETE /things/:id`) and the repository calls behind them: is the query scoped by `workspaceId` (or user) as well as by `id`?
- Bulk operations that accept a list of ids (link, reorder, delete): is **every** id checked, not just the first?
- Joins that cross tenants (e.g. load a skill by id, then link it to an agent from another workspace).
- Admin-only actions reachable without a role check; feature flags used as security.
- IDs from the request body trusted over the authenticated context (`getContext`).

## How to decide
- Follow the id from the route param to the SQL. If the `WHERE` has no tenant condition and nothing earlier verified ownership, it is an IDOR.
- UUIDs being hard to guess is not authorisation.

## Example
```ts
// Bad: any workspace can delete any skill
await db.delete(skills).where(eq(skills.id, id));
// Good
await db.delete(skills).where(and(eq(skills.id, id), eq(skills.workspaceId, ws)));
```

## Severity
- **CRITICAL**: read/write/delete of another tenant's data is possible.
- **WARNING**: ownership checked on read but not on write, or only for some ids in a batch.
- **SUGGESTION**: the check exists but lives in the route instead of the use case/repository.

## Do not flag
- Single-tenant code paths explicitly documented as such.
- Public, intentionally unauthenticated endpoints (health, static).
