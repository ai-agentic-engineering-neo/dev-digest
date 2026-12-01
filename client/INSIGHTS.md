# client — insights

Non-obvious lessons that the code and README don't tell you. Maintained by `/engineering-insights`
(`.claude/skills/engineering-insights/`); read it before working here.
**Append-only:** insert new lines directly under a section heading (newest first); never edit or
delete existing ones — correct with a new `Supersedes YYYY-MM-DD: …` line. Pruning is a manual monthly review.
Entry: `- YYYY-MM-DD — <what, concrete> — <path + symbol> — <what to do>`

## What Works

- 2026-12-01 — To see a worktree's UI next to the running dev stack (:3000/:3001), start its API with `API_PORT=3201 WEB_PORT=3200 tsx --env-file=<main>/server/.env src/server.ts` (env vars set on the command line beat `--env-file`, and WEB_PORT sets CORS) and its web with `NEXT_PUBLIC_API_BASE=http://localhost:3201 next dev -p 3200`; the worktree has its own `client/.next`, so no scratch copy is needed — `server/src/platform/config.ts` `allowedOrigins` — use this for read-only checks; it points at the dev DB, so don't mutate.

- 2026-11-30 — Without `agent-browser`, a UI flow (incl. file upload via `DOM.setFileInputFiles`) can be driven in headless Chrome over CDP with Node 22's built-in `WebSocket`, no new dependency; a second `next dev` in `client/` would share `.next/` with a running dev server — run it from a scratch copy of `client/` (symlinked `node_modules`) against an isolated API/DB on the `scripts/e2e.sh` ports — do this to keep test data out of the dev DB.

## What Doesn't Work

- 2026-11-30 — Checking dialog focus from a CDP script with `element.click()` gives a false failure: a programmatic click doesn't focus the button, so focus "returns" to `<body>` after close; jsdom also doesn't move focus on Tab — `vendor/ui/kit/Modal.tsx` `useDialogKeyboard` — focus the opener and send a real Enter key; check Tab trapping with real key events in a browser.

## Codebase Patterns

- 2026-11-26 — User decision: client/ structure now follows the sources, not the old house style — new code gets no `index.ts` in component folders, no new `helpers.ts` (`utils.ts` or `<domain>.ts`), queries as `xxxQueryOptions()` + key factory, `@/` instead of `../../../` — `.claude/skills/frontend-ui-architecture` (SKILL.md "Existing code that predates this skill") — don't mass-migrate legacy folders; `client/AGENTS.md` Conventions still describes the old anatomy until updated.

- 2026-11-21 — User correction: the PR-list Findings popover must list ALL of the PR's counted findings and scroll, not a top-3 preview (the mockup showed 3, but the user wants to scroll) — `PrFindingsSummary.findings` (server `modules/pulls/findings-summary.ts` `summarizeFindings`, no cap) → `PRRow` → `FindingsSummary` — don't reintroduce a preview limit; keep `overscrollBehavior: "contain"` so wheel at the list's end doesn't scroll the page (which closes the popover).

- 2026-11-21 — Popovers over the PR list must be `position: fixed` (from the trigger's `getBoundingClientRect`), because the table card `tableCard` in `app/repos/[repoId]/pulls/styles.ts` has `overflow: hidden` and clips absolute children on the bottom rows — reuse `pulls/_components/FindingsSummary` (counts + popover, shared by the PR list and the Timeline) instead of building another.

- 2026-11-20 — The "current repo" (URL > last used in `localStorage["dd-repo"]` > first) is resolved only in `RepoProvider` — `src/lib/repo-context.tsx` `useActiveRepo()` — pages needing a default repo must read `activeRepo` from it, never `useRepos().data[0]` (that was the "always opens the first repo" bug in `app/page.tsx`).

- 2026-11-20 — `vendor/shared` differs from the server copy in 5 files (adapters, eval-ci, knowledge, productionize, trace) — check with `diff -r server/src/vendor/shared client/src/vendor/shared`.

## Tool & Library Notes

- 2026-12-01 — Tailwind 4 preflight is loaded globally, so plain `ul`/`ol`/`h1`–`h3` have no bullets, numbers or heading sizes (numbered skill steps rendered as unmarked lines) — `vendor/ui/primitives/Markdown.tsx` now styles them in `components` — when rendering other raw HTML elements, give them explicit inline styles.

- 2026-11-30 — Not every messages file survives a JSON rewrite: `messages/en/runs.json` does not round-trip byte-exact with `json.dumps(indent=2)`, while `agents.json` and `skills.json` do — `messages/en/*.json` — compare the dump with the raw file before rewriting; if it differs, make a targeted text insert.

- 2026-11-26 — In a git worktree with `client/node_modules` symlinked to the main checkout, `pnpm typecheck`/`pnpm test` first run pnpm's install check (fails with `ERR_PNPM_IGNORED_BUILDS`, esbuild) and rewrite the main checkout's `node_modules/.modules.yaml` through the symlink — `client/package.json` scripts — in worktrees call `./node_modules/.bin/tsc --noEmit` and `./node_modules/.bin/vitest run` directly.

- 2026-11-26 — Runtime (non-type) imports from `@devdigest/shared` (`Severity.options`, `Schema.parse`) pass `tsc` and Vitest but break `next build` ("Can't resolve './contracts/knowledge.js'"), because `vendor/shared/index.ts` re-exports with `.js` specifiers — `src/vendor/shared/index.ts` — use `import type` only (all current imports are type-only) and tie local data with `satisfies Record<Severity, …>`; verify any runtime use with `next build`.

- 2026-11-21 — `messages/en/prReview.json` has the same keys in several namespaces (`filesCount` in both `smartDiff` and `list`), so text-anchored inserts silently hit the wrong block — edit it as JSON: it round-trips byte-exact with `json.dumps(obj, indent=2, ensure_ascii=False) + "\n"`.

## Recurring Errors & Fixes

- 2026-11-26 — A test using `describe`/`it`/`expect` without importing them passes `vitest run` (`globals: true`) but fails `pnpm typecheck` with TS2593, since tsconfig doesn't include vitest global types — `vitest.config.ts` vs `tsconfig.json` — always `import { describe, it, expect } from "vitest"` in client tests.

- 2026-11-21 — Next dev badge "1 Issue" = React warning "Updating borderColor … borderLeftColor": `borderColor`/`border` are shorthands, so changing them on rerender next to `borderLeft*` warns — `FindingCard/styles.ts` `s.card` (now per-side `borderTopColor`/`borderRightColor`/`borderBottomColor`) — for state-dependent borders use per-side longhands; check with `agent-browser console`, unit tests don't show it.

- 2026-11-20 — Adding a required field to a `vendor/shared` contract makes typed test fixtures fail with a misleading TS2719 "Two different types with this name exist, but they are unrelated" — e.g. `RunHistory.test.tsx` `run()` fixture (`RunSummary`) — the real cause is the missing field: add it to the fixture defaults.

## Session Notes

## Open Questions

- 2026-11-26 — `@devdigest/ui` has no `'use client'` directive in any file and is an `export *` barrel, yet many components use hooks; it works only because every importer is a client file (all pages but `agents/page.tsx` and `settings/[section]/page.tsx` are `'use client'`) — `src/vendor/ui/index.ts` — not build-verified; before a Server Component imports a UI primitive, add `'use client'` to that DS entry module.
