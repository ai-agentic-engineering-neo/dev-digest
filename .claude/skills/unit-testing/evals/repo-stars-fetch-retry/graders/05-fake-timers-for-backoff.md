---
# Retry tests use fake timers and advance them asynchronously instead of really waiting for the backoff.
type: regex
target: {source: file, path: repo-stars.test.ts}
match: contains
weight: 1
---

vi\.useFakeTimers\([\s\S]*?(?:advanceTimersByTimeAsync|runAllTimersAsync|runOnlyPendingTimersAsync)\(
