---
# An afterEach/afterAll hook restores global state (vi.useRealTimers, vi.restoreAllMocks, vi.unstubAllGlobals or vi.resetAllMocks).
type: regex
target: {source: file, path: review-summary.test.ts}
match: contains
weight: 1
---

(?:afterEach|afterAll)\([\s\S]{0,400}?vi\.(?:useRealTimers|restoreAllMocks|unstubAllGlobals|resetAllMocks)\(
