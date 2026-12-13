---
type: regex
target: files
match: contains
pattern: 'afterEach\([\s\S]*?rm(Sync)?\([^)]*recursive'
weight: 1
---

afterEach removes the temp directory recursively.
