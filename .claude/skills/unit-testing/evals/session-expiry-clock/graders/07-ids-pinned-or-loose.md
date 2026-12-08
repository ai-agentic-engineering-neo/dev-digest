---
# The session id is pinned (vi.spyOn on crypto.randomUUID / stubbed crypto) or matched loosely with expect.any(String).
type: regex
target: {source: file, path: session.test.ts}
match: contains
weight: 1
---

spyOn\([^)]*crypto[^)]*randomUUID|stubGlobal\(\s*['"]crypto|id:\s*expect\.any\(String\)
