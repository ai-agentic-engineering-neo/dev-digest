---
type: regex
target: files
match: not_contains
pattern: '\bsetTimeout\(|\bsleep\('
weight: 1
---

The test never waits in real time: no setTimeout or sleep.
