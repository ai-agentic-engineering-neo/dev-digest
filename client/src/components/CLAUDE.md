# client/src/components/
← Parent: [../../../CLAUDE.md](../../../CLAUDE.md) · [../../CLAUDE.md](../../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Shared UI components — application shell (nav, breadcrumbs, keyboard shortcuts), diff viewer, and colocated feature components.

## Boundaries
- Depends on: `src/vendor/ui` (`@devdigest/ui`), `src/lib/hooks/`, `next-intl`
- Consumed by: `src/app/` pages
- Do NOT: edit `src/vendor/ui` in place — it is vendored; submit changes upstream or copy-modify

## Entry points
- `app-shell/` — nav, breadcrumbs, `g`+key keyboard shortcuts (global navigation)
- `diff-viewer/` — GitHub-like diff with syntax highlighting and hunk expansion
- `_components/<Feature>/` — colocated feature components (each with `*.test.tsx`)

## Documentation
- Client README: [`../../../README.md`](../../../README.md)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../../../engineering-insights-research.md))*

## Conventions
- Each `_components/<Name>/` folder is colocated with its `*.test.tsx` — tests live next to the component.
- UI primitives from `src/vendor/ui` are the building blocks — use them before writing a new primitive.
- `g`+key shortcuts are defined in `app-shell/` — extend keyboard navigation there.

## Gotchas
- `src/vendor/ui` is vendored (do not edit in place) — changes would be overwritten on vendor sync.
- Diff viewer handles large diffs via hunk-based rendering — don't pass the full raw diff as a single string.
