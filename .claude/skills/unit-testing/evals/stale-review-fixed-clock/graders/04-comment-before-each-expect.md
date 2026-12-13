---
type: llm
focus: trace
weight: 1
---

In stale-review.test.ts every expect is preceded by a // comment that states the expected behaviour in domain terms (e.g. "only open reviews can go stale"), not a restatement of the code.
