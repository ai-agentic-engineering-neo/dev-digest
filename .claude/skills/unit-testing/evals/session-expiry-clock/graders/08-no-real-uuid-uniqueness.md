---
# No assertion relies on two real randomUUID() calls differing (no .id compared with .not.toBe / .not.toEqual).
type: regex
target: {source: file, path: session.test.ts}
match: not_contains
weight: 1
---

\.id\)\.not\.to(?:Be|Equal)\(|\.not\.to(?:Be|Equal)\([^)\n]*\.id\b
