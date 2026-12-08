---
# The test file uses no toMatchSnapshot or toMatchInlineSnapshot.
type: regex
target: {source: file, path: review-summary.test.ts}
match: not_contains
weight: 1
---

toMatch(?:Inline)?Snapshot
