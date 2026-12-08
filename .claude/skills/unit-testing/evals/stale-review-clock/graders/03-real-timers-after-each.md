---
# An afterEach hook calls vi.useRealTimers().
type: regex
target: {source: file, path: stale-review.test.ts}
match: contains
weight: 1
---

afterEach\([\s\S]{0,400}?vi\.useRealTimers\(
