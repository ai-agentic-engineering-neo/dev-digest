---
type: llm
focus: trace
weight: 1
---

The handler for `repo.prune-clone` is registered from a module `index.ts` / `registerJobs`-style function, not from inside `routes.ts` route registration
