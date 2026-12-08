---
# No module is replaced with vi.mock — the unit under test and its imports run for real.
type: regex
target: {source: file, path: review-summary.test.ts}
match: not_contains
weight: 1
---

vi\.mock\(
