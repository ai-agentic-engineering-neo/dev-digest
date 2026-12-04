---
name: missing-indexes
description: Flag schema or query changes when a new WHERE, JOIN, ORDER BY or foreign-key column on a growing table has no supporting index.
type: custom
---

## What to check
- New queries filtering or sorting by a column: is there an index (or a composite index whose leading column matches)?
- New foreign keys: Postgres does NOT index FK columns automatically — cascades and joins on them scan.
- `ORDER BY … LIMIT` on a large table without an index on the sort key.
- `LIKE '%…'`, functions on the column (`lower(email)`), or casts that prevent index use.

## How to decide
- Look in the diff's schema files (`server/src/db/schema/*`) for `index(...)` definitions and in the new migration.
- Only flag tables that grow with usage (runs, findings, events, files); skip small lookup tables.

## Example
```ts
// Bad: new FK + filter, no index
runId: uuid('run_id').references(() => agentRuns.id),
// Good
(t) => ({ runIdx: index('findings_run_idx').on(t.runId) })
```

## Severity
- **WARNING**: missing index on a hot query or an FK of a growing table.
- **SUGGESTION**: composite-order or partial-index improvements.

## Do not flag
- Primary keys and columns with a unique constraint (already indexed).
- Queries only used in tests or one-off scripts.
