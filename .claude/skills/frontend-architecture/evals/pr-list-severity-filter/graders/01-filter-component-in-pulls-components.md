---
type: llm
focus: trace
weight: 1
---

The new filter UI is a component folder under `client/src/app/repos/[repoId]/pulls/_components/` (e.g. `SeverityFilter/`) with the component file, a colocated `*.test.tsx`, and an `index.ts` that re-exports it by name (no `export *`, no default)
