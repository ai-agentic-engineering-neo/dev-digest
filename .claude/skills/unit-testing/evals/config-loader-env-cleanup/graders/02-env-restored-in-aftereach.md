---
type: regex
target: files
match: contains
pattern: 'afterEach\([\s\S]*?(vi\.unstubAllEnvs\(\)|process\.env\[[^\]]+\]\s*=)'
weight: 1
---

afterEach puts env vars back: vi.unstubAllEnvs() or saved values assigned to process.env.
