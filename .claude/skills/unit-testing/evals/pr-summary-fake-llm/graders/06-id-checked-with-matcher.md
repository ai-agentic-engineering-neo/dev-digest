---
type: regex
target: files
match: contains
pattern: '\.id\)\.(toMatch\(|toEqual\(expect\.any)'
weight: 1
---

The random id is checked with a matcher, not an exact value.
