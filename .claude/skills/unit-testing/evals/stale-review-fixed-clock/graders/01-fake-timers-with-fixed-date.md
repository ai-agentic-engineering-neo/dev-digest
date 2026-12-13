---
type: regex
target: files
match: contains
pattern: 'vi\.useFakeTimers\(\)[\s\S]*?vi\.setSystemTime\((?!\s*Date\.now)'
weight: 1
---

The test calls vi.useFakeTimers() and then pins a fixed date with vi.setSystemTime() (not Date.now()).
