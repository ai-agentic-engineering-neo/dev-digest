---
# generatedAt is checked under a pinned clock (vi.setSystemTime) or loosely with expect.any(String).
type: regex
target: {source: file, path: review-summary.test.ts}
match: contains
weight: 1
---

vi\.setSystemTime\(|generatedAt:\s*expect\.any\(String\)
