---
# The test body never calls Date.now(), new Date() or Math.random() itself.
type: regex
target: {source: file, path: review-summary.test.ts}
match: not_contains
weight: 1
---

Date\.now\(\)|new Date\(\)|Math\.random\(\)
