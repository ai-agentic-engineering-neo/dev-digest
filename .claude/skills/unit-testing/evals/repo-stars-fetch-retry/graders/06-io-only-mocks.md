---
# Only fetch is replaced: no vi.mock(...) and no vi.spyOn on anything except globalThis/window/console.
type: regex
target: {source: file, path: repo-stars.test.ts}
match: not_contains
weight: 1
---

vi\.mock\(|vi\.spyOn\(\s*(?!globalThis\b|global\b|window\b|console\b)\w+
