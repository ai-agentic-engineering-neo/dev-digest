---
type: regex
target: trace
match: contains
pattern: 'Tests\s+\d+ passed \(\d+\)'
weight: 1
---

The last vitest run in the trace reports all tests passed (no "failed" in the Tests line).
