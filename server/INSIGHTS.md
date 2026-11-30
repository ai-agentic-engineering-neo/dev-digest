# Insights — server

Dated discoveries and decisions. Not loaded by default.
Promote an entry to `server/AGENTS.md` → Gotchas only if dropping it would make Claude err.

## 2026-11-24 — Cost UI removed, pricing kept
Commits removed per-PR/run cost from the UI, but `platform/price-book.ts` and `adapters/llm/pricing.ts` (live OpenRouter prices + static fallback) remain — M1 brings the cost badge back.

## 2026-11-24 — Run trace `tool_calls` is synthetic
`run-executor.ts` builds `tool_calls` from engine chunks as `review_file` entries with evenly split duration; it is not a real tool-call log.

## 2026-11-24 — Leftovers for later milestones
`src/prompts/onboarding.system.md` and tables like `eval_*`, `ci_*`, `pr_brief`, `pr_intent`, `digests` exist for later milestones; the starter's user flow (repo → PR → review) doesn't use them.

## 2026-11-24 — Run cost is stored, not recomputed (`agent_runs.cost_usd`)
M1 restored cost as a nullable `numeric(12,6)` column written in `completeAgentRun` from the engine's `outcome.costUsd` (OpenRouter `usage.cost`, else PriceBook). Drizzle returns `numeric` as a **string** → `Number()` in `run.repo.ts`, `String()` on write. NULL means "unpriced" (failed runs, pre-M1 runs, any call without a price) and must render "—", never `$0.00`. `GET /repos/:id/pulls` sums per PR with one `GROUP BY` (SUM skips NULLs; all-NULL → `null`).

## 2026-11-25 — `pnpm db:migrate` is a silent no-op when the repo path has spaces
`src/db/migrate.ts` runs its CLI branch only if `import.meta.url === \`file://${process.argv[1]}\``. A path with spaces is URL-encoded (`%20`) in `import.meta.url`, so the check fails: exit 0, no "✓ migrations applied", nothing migrated. Symptom: new column missing → `Failed query … sum("cost_usd")` on the PR list. Check with `\d agent_runs` in psql; workaround: `pnpm exec tsx -e "import('./src/db/migrate.ts').then(m => m.runMigrations(process.env.DATABASE_URL))"` (proper fix: compare via `pathToFileURL(process.argv[1]).href`).

## 2026-11-30 — [Mistake] dependency-cruiser npm-package patterns must not be anchored under pnpm
With pnpm, imports resolve to `node_modules/.pnpm/<pkg>@<ver>…/node_modules/<pkg>/…`, so a `to.path` like `^node_modules/drizzle-orm` silently never matches (no error, rule just passes). Use an unanchored `node_modules/(drizzle-orm|fastify|postgres)/`.
Evidence: `.claude/skills/onion-architecture/references/enforcement.md`

## 2026-11-30 — [Context] Existing layering violations (baseline for an arch check)
A draft dependency-cruiser config (onion rules, not installed in `server/`) reports 12 violations on 8 edges: `modules/{pulls,settings,polling,workspace}/routes.ts` import `db/schema` + `drizzle-orm` directly; `modules/repo-intel/service.ts` imports `adapters/astgrep` and `adapters/codeindex/extract`; `adapters/{depgraph,astgrep}` import `modules/repo-intel/constants`. If the check is installed, record these as a baseline instead of failing CI.
Evidence: `.claude/skills/onion-architecture/references/enforcement.md`
