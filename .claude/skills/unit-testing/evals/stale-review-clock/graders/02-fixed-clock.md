---
# Time is pinned with vi.useFakeTimers() followed by vi.setSystemTime(...).
type: regex
target: {source: file, path: stale-review.test.ts}
match: contains
weight: 1
---

vi\.useFakeTimers\([\s\S]*?vi\.setSystemTime\(
