---
type: regex
target: files
match: contains
pattern: 'spyOn\(console,\s*.warn.\)'
weight: 1
---

The unknown-log-level case spies on console.warn.
