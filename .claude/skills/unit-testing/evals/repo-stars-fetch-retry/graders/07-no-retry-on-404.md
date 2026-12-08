---
# A 404 test checks both that the call fails (rejects / toThrow / 'Repo not found') and that fetch was called exactly once.
type: regex
target: {source: file, path: repo-stars.test.ts}
match: contains
weight: 1
---

404(?=[\s\S]{0,600}?toHaveBeenCalledTimes\(1\))(?=[\s\S]{0,600}?(?:rejects|toThrow|Repo not found))
