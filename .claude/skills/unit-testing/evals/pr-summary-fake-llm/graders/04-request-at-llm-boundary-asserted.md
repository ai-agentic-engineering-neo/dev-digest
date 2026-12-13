---
type: regex
target: files
match: contains
pattern: '\.calls\[0\]|toHaveBeenCalledWith\(\s*\{'
weight: 1
---

The test asserts the request that reached the fake provider.
