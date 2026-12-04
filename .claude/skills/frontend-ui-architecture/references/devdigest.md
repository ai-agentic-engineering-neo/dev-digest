# DevDigest `client/`: how the rules map

Project-specific notes for `client/` (Next.js 15 App Router, React 19, TanStack Query 5,
next-intl). `client/CLAUDE.md` and `client/INSIGHTS.md` take precedence over this file
when they disagree. Facts checked on 2026-12-02; verify before relying on counts.

## Architecture in one paragraph

The client is a **client-heavy App Router app over a separate Fastify API**. In the
Next.js data-model terms (nextjs-app-router.md §4), it uses the **HTTP APIs model**: all
data goes `component → hook in src/lib/hooks → src/lib/api.ts → Fastify`. There are no
Server Actions, no Route Handlers and no server-only data layer. Most route views are
`'use client'`. So the DAL / `server-only` / Server Action rules don't apply until
server-side calls are introduced. When that happens, follow nextjs-app-router.md §4–§7
and record the decision in `client/CLAUDE.md`.

## Where things go

| Kind × scope | DevDigest location |
|---|---|
| Route entry | `src/app/<route>/page.tsx`, thin (e.g. `app/agents/page.tsx` renders `<AgentsListView/>`) |
| Route-specific UI | `src/app/<route>/_components/<Name>/` (PascalCase folder: `Name.tsx`, `Name.test.tsx`, `constants.ts`, `helpers.ts`, `styles.ts`, `index.ts`); private children in nested `_components/` |
| UI shared across routes | `src/components/<kebab-group>/` (e.g. `run-cost-badge/RunCostBadge.tsx`, `diff-viewer/`) |
| UI primitives (design system) | `src/vendor/ui` (`@devdigest/ui`): read `src/vendor/ui/README.md` before adding one |
| Server data (queries/mutations) | `src/lib/hooks/<domain>.ts` (`agents.ts`, `reviews.ts`, `trace.ts`, `repo-intel.ts`, `core.ts`) |
| HTTP client | `src/lib/api.ts`, the only one (`apiFetch`, `ApiError`, `NEXT_PUBLIC_API_BASE`) |
| Backend contract types | `@devdigest/shared` (`src/vendor/shared`). It's a **copy** of `server/src/vendor/shared`, so a contract change lands in both |
| App-wide helpers | `src/lib/*.ts` named by purpose (`format-cost.ts`, `github-urls.ts`, `severity.ts`, `model-label.ts`) |
| Providers / app context | `src/lib/providers.tsx`, `repo-context.tsx`, `theme.tsx`, `toast.tsx` |
| UI text | `messages/<locale>/*.json` via next-intl, never hardcoded |
| Styles | `styles.ts` in the component folder (typed `CSSProperties` objects, `s.*`), CSS variables for tokens |

Mapping to the generic ladder (SKILL.md §1): `src/lib/hooks/<domain>.ts` plays the role of
the **feature data layer**, and `src/lib/<purpose>.ts` the role of shared helpers/utils.
There is no `src/features/` folder yet. Create `src/features/<domain>/` only when
domain UI + logic is used by 2+ routes and doesn't fit `src/components/`. Discuss that
with the user first, because it introduces a new top-level convention.

## Known gaps vs. the skill's rules

Treat these as existing debt. Don't widen it in new code, and fix it when you touch the
area, but don't mass-refactor without being asked.

1. **Aggregate barrel `src/lib/hooks/index.ts`** (`export *` from 5 domain files). New code
   imports `@/lib/hooks/<domain>` directly. The single-entry `index.ts` files in
   `src/components/*` (`export * from "./RunCostBadge"`) are fine.
2. **Inline query keys.** Hooks write keys inline (`["agents"]`, `["agent", id]`), and some
   pages invalidate by raw key (`["pr-runs", prId]` in `app/repos/[repoId]/pulls/[number]/page.tsx`).
   New hooks: put a key factory / `queryOptions` per domain file and invalidate through it
   (layering-examples.md §2).
3. **Deep relative imports.** ~50 imports climb 3+ levels (`../../../../lib/hooks/agents`).
   Use `@/` across boundaries (`@/lib/hooks/agents`).
4. **Mixed folder casing for shared UI.** `src/components/` uses kebab-case group folders
   with PascalCase files inside, while `_components/` uses PascalCase folders. Keep each
   directory consistent with its neighbours. Don't rename existing folders unprompted.
5. **Heavy client pages.** The largest pages (`pulls/[number]/page.tsx` ~185 lines,
   `pulls/page.tsx`, `agents/[id]/page.tsx`) are `'use client'` and hold view logic.
   When editing them, move view logic into a `_components/<Name>View/` and keep `page.tsx`
   as a thin entry, as `app/agents/page.tsx` already does.

## Commands to verify a structural change

From `client/`: `pnpm typecheck` · `pnpm test` (fetch mocked) · `pnpm build` for
boundary/bundling errors. Real browser flows live in `../e2e`.
