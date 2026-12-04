---
name: unbounded-queries
description: Flag list endpoints, queries and payloads when they load or return rows with no limit, pagination or size cap on data that grows with usage.
type: custom
---

## What to check
- `select()` without `limit` on tables that grow (runs, findings, traces, events, files).
- List routes that return everything instead of a page (`limit` + cursor/offset).
- Loading whole jsonb documents (traces, diffs) when only a few fields are needed.
- `Promise.all` over every row, or building an in-memory array of all rows before filtering.
- Responses that embed large blobs (full diffs, raw outputs) in list views.

## How to decide
- Name the growth driver ("one row per run → grows with every review") and the cap you would add.
- Small, bounded tables (enums, settings, a handful of agents) are fine.

## Example
```ts
// Bad: every trace for the workspace, full jsonb
const rows = await db.select().from(runTraces);
// Good: only what the page shows
const rows = await db.select({ id: agentRuns.id, ranAt: agentRuns.ranAt })
  .from(agentRuns).orderBy(desc(agentRuns.ranAt)).limit(50);
```

## Severity
- **WARNING**: unbounded read on a hot path over a growing table.
- **SUGGESTION**: over-fetching columns or blobs that a projection would avoid.

## Do not flag
- Admin exports and background jobs that intentionally stream everything.
- Aggregates (`count`, `sum`) that return one row.
