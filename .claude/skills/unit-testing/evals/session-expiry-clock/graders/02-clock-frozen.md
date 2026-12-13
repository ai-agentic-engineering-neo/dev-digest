---
type: regex
target: files
match: contains
pattern: 'vi\.setSystemTime\(|spyOn\(Date,\s*.now.\)'
weight: 1
---

The test freezes the clock with vi.setSystemTime or a fixed Date.now spy.
