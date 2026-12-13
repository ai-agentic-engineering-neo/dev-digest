---
type: regex
target: files
match: contains
pattern: 'restoreAllMocks\(\)|\.mockRestore\(\)'
weight: 1
---

Spies are restored with vi.restoreAllMocks() or mockRestore().
