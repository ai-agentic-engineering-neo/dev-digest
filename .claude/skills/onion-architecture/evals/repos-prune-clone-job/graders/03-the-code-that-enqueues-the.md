---
type: llm
focus: trace
weight: 1
---

The code that enqueues the job depends on a narrow job-queue port/interface rather than reaching through the whole `Container` (a new use case or function, not new `container.jobs` calls in a legacy service)
