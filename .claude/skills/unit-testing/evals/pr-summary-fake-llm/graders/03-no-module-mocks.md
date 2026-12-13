---
type: regex
target: files
match: not_contains
pattern: 'vi\.mock\(|spyOn\([^)]*(buildPrompt|estimateCost)'
weight: 1
---

The test does not vi.mock a module and does not spy on summarize.ts helpers (buildPrompt, estimateCost).
