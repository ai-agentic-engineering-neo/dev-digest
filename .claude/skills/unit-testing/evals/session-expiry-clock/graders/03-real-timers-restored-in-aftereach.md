---
type: regex
target: files
match: contains
pattern: 'afterEach\(\s*\(\)\s*=>\s*(\{[^}]*)?vi\.(useRealTimers|restoreAllMocks)\(\)'
weight: 1
---

afterEach restores real timers (or the Date.now spy).
