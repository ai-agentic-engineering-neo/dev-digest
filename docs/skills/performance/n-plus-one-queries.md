---
name: n-plus-one-queries
description: Flag changed code when it runs a database query, HTTP call or other I/O inside a loop or per-item callback where one batched call would do.
type: custom
---

## What to check
- `await db…`, repository calls, `fetch`, GitHub/LLM API calls inside `for`/`for…of`/`while`, `.map(async …)`, `.forEach`, or per-row resolvers.
- `Promise.all(items.map(fetchOne))` over unbounded lists — parallel N+1 still costs N round-trips and can exhaust the pool or a rate limit.
- Lazy relation loading per row instead of a join or `inArray(...)`.

## How to decide
- Estimate N: if the list is bounded and small by construction (≤ ~5, e.g. enum values), do not flag.
- Name the batched alternative: one query with `inArray`, a join, a bulk endpoint, or a `Map` built from one prefetch.

## Example
```ts
// Bad: one query per PR
for (const pr of prs) pr.runs = await runsRepo.byPr(pr.id);
// Good: one query, grouped in memory
const runs = await runsRepo.byPrs(prs.map((p) => p.id));
```

## Severity
- **CRITICAL**: N+1 on a request hot path over an unbounded list (list pages, webhooks, sync jobs).
- **WARNING**: N+1 in background jobs or over lists that grow with usage.
- **SUGGESTION**: small, bounded loops where batching only simplifies the code.

## Do not flag
- Loops that must be sequential for correctness (pagination cursors, rate-limited APIs with explicit throttling).
- One-off scripts and migrations.
