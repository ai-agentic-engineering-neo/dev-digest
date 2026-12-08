---
# isReviewStale itself is not mocked: no vi.mock, no vi.spyOn on it, no vi.fn standing in for it.
type: regex
target: {source: file, path: stale-review.test.ts}
match: not_contains
weight: 1
---

vi\.mock\(|vi\.spyOn\([^)]*isReviewStale|isReviewStale\s*[:=]\s*vi\.fn
