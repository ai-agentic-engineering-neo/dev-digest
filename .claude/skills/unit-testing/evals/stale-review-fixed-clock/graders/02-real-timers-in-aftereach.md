---
type: regex
target: files
match: contains
pattern: 'afterEach\(\s*\(\)\s*=>\s*(\{[^}]*)?vi\.useRealTimers\(\)'
weight: 1
---

afterEach restores the clock with vi.useRealTimers().
