---
type: regex
target: files
match: contains
pattern: 'mkdtemp(Sync)?\('
weight: 1
---

Config files are written into a temp directory made with mkdtemp.
