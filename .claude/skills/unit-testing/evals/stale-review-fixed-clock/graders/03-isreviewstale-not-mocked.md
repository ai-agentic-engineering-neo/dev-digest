---
type: regex
target: files
match: not_contains
pattern: 'vi\.mock\(|spyOn\([^)]*isReviewStale|isReviewStale\s*[:=]\s*vi\.fn'
weight: 1
---

isReviewStale itself is not mocked: no vi.mock, no spy on it, no vi.fn standing in for it.
