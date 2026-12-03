# client — insights

Gotchas and lessons learned. Imported into CLAUDE.md, so keep it lean (~80 lines).
**Append-only**, written by the `engineering-insights` skill (`.claude/skills/engineering-insights`).
Format: `- **YYYY-MM-DD · title** → why → ALWAYS/NEVER do X. _(evidence: path + symbol)_` (one line, no line numbers).
Never edit or delete entries in a session; supersede with a new dated entry. Pruning is a human task.

## What Works
- **2026-11-29 · Verify `pnpm build` without touching the running dev server** → client tsconfig aliases all point inside client/, so an rsync copy (minus .next/node_modules) with a symlinked node_modules builds the same code into its own .next → ALWAYS build such a copy in the scratchpad when the dev server is up, instead of skipping the build. _(evidence: client/tsconfig.json `paths`, client/next.config.mjs)_

## What Doesn't Work
- **2026-11-29 · Value imports from @devdigest/shared break `pnpm build` only** → tsc and vitest pass, but webpack can't resolve vendor/shared's `./contracts/*.js` re-exports → ALWAYS `import type` from shared and mirror runtime constants in src/lib (skill-limits.ts, feature-models.ts); run `pnpm build` after touching shared imports. _(evidence: src/lib/skill-limits.ts, src/lib/feature-models.ts)_
- **2026-11-29 · `pnpm build` while `pnpm dev` is running breaks the dev server** → both write `client/.next`, so the running dev server starts failing with 'Cannot find module ./vendor-chunks/…' / '__webpack_modules__[moduleId] is not a function' → NEVER build in client/ while the user's dev server runs; to verify a build, serve it with `next start -p 3005` only after warning, and tell the user to `rm -rf .next && pnpm dev`. _(evidence: client/.next, next.config.mjs (default distDir))_
- **2026-11-29 · diff-viewer helpers.ts cannot import from comments.ts** → comments.ts already imports the `Line` type from helpers.ts, so even a type-only edge back trips FUA-no-circular in `pnpm arch` → NEVER import comments.ts into helpers.ts; inline the `RIGHT:${line}` key (or move shared bits to a third file). _(evidence: src/components/diff-viewer/helpers.ts `partitionFindings`)_

## Codebase Patterns
- **`@devdigest/shared` is a vendored copy** (`src/vendor/shared`) that has drifted from `server/src/vendor/shared` → contract changes need both copies updated.
- **2026-11-23 · Shared RunCostBadge reads the `common` i18n namespace** → component tests that wrap NextIntlClientProvider with only their own namespace (e.g. `prReview`) miss its tooltip key → ALWAYS pass `{ <ns>, common }` messages when the tree renders RunCostBadge. _(evidence: src/components/run-cost-badge/RunCostBadge.tsx `RunCostBadge`)_
- **2026-11-26 · FindingsPanel is mounted once per ReviewRunAccordion** → panel-local React state (severity filter, Hide low confidence) is automatically per-run, and counts derived from its `findings` prop stay in sync after accept/dismiss refetches → ALWAYS keep per-run list filters as FindingsPanel state derived from props, not in the URL or a global store. _(evidence: src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx `FindingsPanel`)_
- **2026-11-29 · client has no ESLint config, so CLAUDE.md layout rules are convention-only** → thin pages, `@/` imports and no cross-route `_components` imports have already drifted (pulls/[number]/page.tsx ~185 lines, dozens of `../../../../../lib` imports) → NEVER assume a green typecheck/test means the layout rules hold; check imports and page size by hand. _(evidence: client/package.json (no eslint), src/app/repos/[repoId]/pulls/[number]/page.tsx `PRDetailPage`)_
- **2026-11-29 · Design tokens are already Tailwind utilities** → vendor/ui/styles.css maps every CSS var in `@theme inline` (bg-bg-surface, text-text-secondary, border-border, text-crit, bg-warn-bg…), so styles.ts objects with var(--x) are unnecessary → ALWAYS style new/touched components with token classes (team decision, frontend-ui-architecture S1/S2). _(evidence: src/vendor/ui/styles.css `@theme inline`)_
- **2026-11-29 · Markdown primitive was unstyled** → vendor/ui Markdown renders `.dd-md` but no stylesheet existed, so Tailwind preflight flattened headings/lists/tables everywhere → markdown typography now lives in src/app/globals.css `.dd-md`; extend it there rather than per-component. _(evidence: src/app/globals.css `.dd-md`, src/vendor/ui/primitives/Markdown.tsx)_

## Tool & Library Notes
- **Component tests mock `fetch`** → a green `pnpm test` doesn't prove the API shape → the e2e suite covers real journeys.
- **2026-11-29 · dependency-cruiser rejects nested-quantifier regexes** → a rule path like `^src/app/[^/]+/(.+/)?_components/` aborts the whole run with 'has an unsafe regular expression. Bailing out.' → ALWAYS write rule paths with flat quantifiers (e.g. `^src/app/.*/_components/`) and re-run `pnpm arch:imports` after editing the config. _(evidence: client/.dependency-cruiser.cjs `FUA-I3-no-cross-route-components`)_
- **2026-12-03 · @testing-library/user-event is not installed in client/** → importing it fails the whole test file at vite import-analysis, and test-writer cannot install packages → ALWAYS use `fireEvent` from @testing-library/react (as FindingsPanel.test.tsx does) unless the dependency is added by the implementer. _(evidence: client/package.json, src/test/blast-harness.tsx)_

## Recurring Errors & Fixes

## Session Notes
- **2026-11-23** · M1 Run Cost Badge: RunCostBadge + lib/format, cost on PR list, timeline, trace drawer, verdict banner.
- **2026-11-26** · L01 homework: severity counters + click-to-filter in FindingsPanel (SeverityCounters, countBySeverity); insights written by the agent via the skill at task end.
- **2026-11-29** · Frontend UI architecture research mapped to client/ code: docs/frontend-ui-architecture-research.md (sources + gaps + open questions for the skill).
- **2026-11-29** · frontend-ui-architecture v1.1.0: pnpm arch guard (depcruise + check.mjs ratchet, CI step), templates, golden files, full-stack checklist, behaviour evals, migration tracker.
- **2026-11-29** · M2 Skills UI: /skills grid + preview drawer, /skills/[id] editor, import modal, agent Skills tab, trace skills meta (built by 3 parallel forks on disjoint folders after a shared hooks/i18n layer).
- **2026-11-29** · L03 Smart Diff: role groups (core→tests→wiring→docs→boilerplate) + findings in diff via renderFinding slot, useSmartDiff, live invalidation; full planner→implementer→test-writer→reviewers→doc-writer pipeline.

## Open Questions
