---
name: react-code-structure
description: "React and Next.js project structure and code organization best practices (2025-26). Use when scaffolding a new React or Next.js project, deciding where a new file goes, reviewing folder layout, or resolving placement debates (feature vs type folders, barrel files, colocation, naming, app/ vs src/, Server Action placement, monorepo splits). Complements react-best-practices (component/hook patterns) and next-best-practices (routing/RSC)."
---

# React & Next.js Code Structure

Where files go, how folders are laid out, and how code is grouped. Modern React and Next.js App Router conventions (2025-26). For concrete folder trees and before/after migrations, see [examples.md](examples.md). For the full source list with dates, see [references.md](references.md).

This skill answers *where files go*. For *how code inside files should look*, use `react-best-practices`. For *Next.js API conventions* (RSC boundaries, async params, metadata, route handlers), use `next-best-practices`.

## Severity Levels

- **CRITICAL** — Will cause scaling pain, circular deps, or force a full re-architecture
- **HIGH** — Will cause bundle bloat, slow dev server, or friction when adding features
- **MEDIUM** — Will hurt discoverability, consistency, or onboarding

---

## Folder Structure (CRITICAL)

The #1 structural decision. Get this wrong early and every other rule becomes harder to apply.

- Organize by **feature**, not by file type — after the first few components, type-based buckets (`components/`, `hooks/`, `utils/`) stop scaling
- Top-level layout: `src/{app, components, features, hooks, lib, stores, types, utils}` — most app code lives inside `features/<name>/`
- Each feature is self-contained: `features/<name>/{api, components, hooks, stores, types, utils, index.ts}`
- Enforce a one-way dependency flow: **shared → features → app**. Features must NOT import from each other — compose them at the app layer
- Use ESLint `import/no-restricted-paths` (or `eslint-plugin-boundaries`) to make the rule enforceable, not aspirational
- Nest folders at most 3-4 levels — deeper nesting signals the feature should split
- For large teams or complex domains, escalate to **Feature-Sliced Design (FSD)**: `app / pages / widgets / features / entities / shared` with strict layer-only-imports-from-below rule
- The legacy React docs "group by type OR by feature, don't overthink" advice is from the Create React App era — modern consensus is feature-based from day one for anything beyond a toy app

## Colocation Rule (CRITICAL)

Kent C. Dodds' rule: **place code as close to where it's relevant as possible.** The foundational principle every other rule in this skill derives from.

- Tests, styles, types, and small helpers live **next to** the component they belong to — not in a mirrored `__tests__/`, `types/`, or `utils/` tree
- Only extract to a shared location when a second consumer actually needs the code — "wait until it hurts"
- A top-level `constants/` folder, a global `interfaces/` folder, or a mirror-tree `__tests__/` are anti-patterns — they group by what a thing *is* instead of what it's *for*
- Colocation makes code easier to delete: moving or removing a feature should be one folder delete, not a scavenger hunt across six directories

## Component Placement (HIGH)

Three buckets, in order of specificity:

- **`src/components/ui/`** — design-system primitives (Button, Input, Dialog). Usually generated from shadcn/ui, wrapping Radix UI or Base UI. No business logic. No app-specific state
- **`src/components/`** (or `src/components/shared/`) — cross-feature app-level components (PageHeader, ErrorBoundary, DataTable). Aware of the app but not of any single feature
- **`src/features/<feature>/components/`** — feature-specific components. Default home for new components. Only promote one level up when a **second** feature needs it, not speculatively

Splitting rules:
- Split a component when it exceeds ~200 lines OR mixes two unrelated concerns
- Compound components (`<Select>` + `<Select.Option>`) belong together in one file or one `select/` folder with an `index.ts` re-export
- The presentational/container split (Dan Abramov, 2015) is **superseded** — Abramov retracted it in 2019. Use custom hooks for the container role. RSC re-introduces a structurally similar server/client split in Next.js App Router apps

## Business Logic Placement (HIGH)

Keep UI components dumb. The rendering layer should not know how data is fetched or where state lives.

- Server state → **React Query / SWR / tRPC**, inside `features/<f>/api/` as custom hooks (`useBillingInvoices`)
- Client state → `useState` first, lift to parent when siblings share, Zustand/Jotai in `features/<f>/stores/` only when truly cross-component
- Cross-cutting concerns (auth, theme, feature flags) → React Context, but treat Context as **dependency injection**, not a global store
- Orchestration logic (combining several API calls, derived view-model data) → feature-local hooks in `features/<f>/hooks/`
- Pure domain logic (calculations, parsing) → plain functions in `features/<f>/utils/` — no React imports, trivially unit-testable
- Do NOT add a top-level `services/` folder unless you have a compelling Angular-style DI reason — modern React consensus collapses services into `api/` + `hooks/` inside the feature

## Constants & Types (HIGH)

- Colocate prop types and small enums in the component file — do not create a parallel type tree
- A **shared** `types/` folder is only for cross-feature DTOs and domain primitives (`User`, `Money`) — not a dumping ground for every interface
- A **shared** `constants/` folder is a code smell — group constants by the feature that owns them (`features/billing/constants.ts`), not by the fact that they are constants
- Do NOT prefix TypeScript interfaces with `I` — `IUser` is a C# habit, not a modern TS convention
- Prefer `type` over `interface` for props and union types; keep `interface` for extendable public contracts
- Import type-only symbols with `import type { ... }` so they are stripped from the runtime bundle

## Naming Conventions (MEDIUM)

Two valid file-naming camps — pick one per project and enforce it:

- **kebab-case files** (`user-card.tsx` exporting `UserCard`) — rising 2025-26 trend. Safer on case-insensitive filesystems, consistent with non-component files, used by shadcn/ui and Bulletproof React
- **PascalCase files** (`UserCard.tsx`) — traditional, matches the export, still dominant in Airbnb-style guides

Universal rules (not contested):
- Components exported as `PascalCase`, regardless of filename style
- Hooks always start with `use` — `useFoo.ts` or `use-foo.ts`
- Non-component modules: camelCase (`formatDate.ts`) or kebab-case (`format-date.ts`)
- Constants: `SCREAMING_SNAKE_CASE`
- Folder names: `kebab-case` (even if filenames are PascalCase) — avoids case-sensitivity issues
- Test files: same name as the subject + `.test.tsx` / `.spec.tsx`

## Barrel Files (HIGH)

A barrel file is an `index.ts` that re-exports from multiple sibling files. In application code they are almost always a mistake.

- Avoid app-wide barrels — TkDodo's measured case: 11k modules dropped to 3.5k (-68%) after removal, Vite dev startup went from 5-10s to fast
- Tree-shaking frequently does NOT eliminate unused re-exports from a barrel — a single named import can pull in the entire barrel's dep graph (one reported case: 552 KB → 64 KB after flattening)
- Next.js `optimizePackageImports` mitigates the dev-memory hit but does not fix bundlers that follow re-exports eagerly
- The **one acceptable barrel** is a feature's public API: `features/<f>/index.ts` exporting a small, curated set of symbols. Everything else inside the feature is imported by relative path
- Barrels are fine inside **library** packages (that's what `main` fields are for) — the rule is against them in app source

## Imports & Path Aliases (MEDIUM)

- Configure a path alias (`@/*` → `src/*`) in `tsconfig.json` `paths` — avoid `../../../` chains
- Enforce import order with `eslint-plugin-import` `import/order`: builtin → external → internal (aliased) → parent → sibling → index. Blank line between groups
- Automated sort via `@trivago/prettier-plugin-sort-imports` is a drop-in alternative
- Enforce feature isolation with `import/no-restricted-paths` — fail the build if `features/billing/*` imports from `features/auth/internal/*`. Features talk via each other's `index.ts` public API only
- Never import from a sibling file via a barrel if a direct path works — barrel imports inside the same feature create unnecessary graph bloat
- Keep `.tsx`/`.ts` extensions out of import paths (let the bundler resolve)

## Test File Placement (MEDIUM)

- Default: **colocate** `.test.tsx` next to the file it tests — `Button.tsx` + `Button.test.tsx` in the same folder
- `__tests__/` folders are a Jest-default legacy pattern — not wrong, but less discoverable and encourages tests to go stale (out of sight, out of mind)
- **E2E tests** are the exception: they span modules, so they live at repo root (`e2e/` or `tests/e2e/`)
- In Next.js App Router projects, do NOT put test files inside `app/` without a route guard — Next.js can pick them up as routes. Use private folders (`_tests`) or route groups, or keep tests outside `app/`

## Styling Organization (MEDIUM)

- Colocate styles with the component — a global stylesheet tree mirroring the component tree is an anti-pattern
- Tailwind is the 2025-26 default. Keep utility classes inline in JSX — this IS colocation
- Manage variants with `class-variance-authority` (`cva`) + `clsx` + `tailwind-merge`. The shadcn/ui convention
- Avoid Tailwind `@apply` for component styles — the official docs discourage it; compose with JSX instead
- CSS Modules remain valid for teams that prefer them; styled-components is in decline for new 2025-26 projects (SSR cost, slow maintenance cadence)
- Design tokens live in Tailwind config (v3) or in a CSS theme block (v4+) — not in a JS constants file

---

## Next.js App Router Structure (HIGH)

The App Router adds a routing layer on top of regular React structure. The key insight: `app/` is **not** where your app code lives. It's where your URL-to-file mapping lives.

### `app/` vs `src/app/`

- Use `src/app/` for any non-trivial project — `create-next-app` prompts for it, Vercel templates default to it
- Next.js searches `app/` at root first, then falls back to `src/app/`. Both are fully supported
- `app/` at repo root is fine only for throwaway demos and learning projects
- Config files (`next.config.js`, `tailwind.config.ts`, `.env`, `tsconfig.json`) stay at repo root in either case

### Thin `app/` Routing Layer

- Treat `app/` as the routing layer, NOT the implementation layer
- `page.tsx`, `layout.tsx`, `route.ts`, `error.tsx`, `loading.tsx` files should be short — mostly imports from `src/features/<feature>/` and minimal composition
- Keep feature logic in `src/features/<name>/` so it is testable without rendering a route and reusable across routes
- Rule of thumb: a `page.tsx` under 30 lines is a good sign. If it grows past that, extract to a feature component

### Private Folders vs Route Groups

Next.js gives you two distinct organizational tools — pick the right one:

- **Private folders** (`_components/`, `_lib/`, `_hooks/`) — underscore prefix opts the folder OUT of routing. Use for files that logically belong to one route and nothing else. E.g. `app/dashboard/_components/stats-panel.tsx`
- **Route groups** (`(marketing)/`, `(dashboard)/`) — parentheses opt the segment OUT of the URL path. Use for layout sharing or splitting the app into top-level sections. NOT a code-grouping mechanism
- Default placement rule: if **two routes** could use it, lift it to `src/features/<feature>/` or `src/components/`. Don't speculatively colocate inside `_components/` and later have to un-nest

### Server vs Client Component Placement

- The `'use client'` directive IS the boundary — do NOT create `components/server/` and `components/client/` folders. That fragments by implementation detail, not by domain
- Mark leaf components `'use client'`; keep parent server components fetching data and passing it down as serializable props
- `.server.tsx` / `.client.tsx` filename suffixes are discouraged — they add noise without helping the module graph
- Think "server shells with client islands" rather than folder separation (Herrington)

### Route Handlers (`route.ts`)

- Group by resource under `app/api/`: `app/api/users/route.ts`, `app/api/users/[id]/route.ts`
- Keep handlers thin — parse request, call a domain function from `src/features/<f>/server/`, serialize response. Shared logic lives in the feature, not duplicated in the route
- Trend 2025: `app/api/*` is shrinking. Use Route Handlers for webhooks, cron, external callers, file streaming, OG images. Everything else should be a Server Action or a direct Server Component fetch

### Server Actions Placement

Three valid conventions — pick one per project:

- **Colocated** `actions.ts` next to the component — fine for small, single-use actions
- **Feature-level `actions/` folder** — `src/features/posts/actions/create-post.ts`. The 2025 default for most teams. One action per file, named exports, `'use server'` at the top
- **Top-level `src/actions/`** — discouraged. It recreates an API layer by stealth and defeats feature isolation

Universal rules:
- Validate inputs with Zod inside the action — never trust the client
- Share domain logic with Route Handlers via `src/features/<f>/server/` functions — do not call one Server Action from another

### `lib/` vs `utils/`

- **`src/lib/`** — integrations and stateful/opinionated modules: `lib/db.ts` (Drizzle client), `lib/auth.ts`, `lib/stripe.ts`. "Wrappers around external things"
- **`src/utils/`** — pure, stateless helpers: `formatDate`, `cn` (Tailwind class merger), `slugify`. No side effects, no I/O
- **`src/config/`** or `src/env.ts` — static configuration, environment parsing (use `@t3-oss/env-nextjs` for typed env vars)
- shadcn/ui places `cn` in `lib/utils.ts` — this collapses the split and is the single biggest source of confusion. Either accept the shadcn convention or move `cn` to `utils/` and keep `lib/` strictly for integrations

### Middleware / Proxy

- Single root file: `middleware.ts` (≤ Next 15) or `proxy.ts` (Next 16+). Cannot be split natively — branch inside using `matcher` config and `request.nextUrl.pathname`
- For multiple concerns (auth, i18n, feature flags), split into modules in `src/middleware/auth.ts`, `src/middleware/i18n.ts` and compose in the single entry file
- Run `npx @next/codemod@latest upgrade` to migrate `middleware.ts` → `proxy.ts` on Next 16

## Monorepo (MEDIUM)

- Do NOT reach for a monorepo for a single app. Turborepo for one `apps/web` is pure overhead
- Split when you have (a) a second deployable (mobile, admin, docs), (b) a shared design system consumed outside the web app, or (c) a backend service distinct from Next
- Canonical layout: `apps/{web,docs,mobile}` + `packages/{ui,db,config,env}` with pnpm workspaces + Turborepo
- Consume workspace packages via `"ui": "workspace:*"`. Next 15+ auto-transpiles workspace packages — no `transpilePackages` config needed
- Keep per-package `tsconfig.json` extending a shared preset in `packages/config/`

---

## Common Anti-Patterns to Flag (CRITICAL)

Quick-reference list for code reviews:

- Top-level `constants/`, `interfaces/`, `types/`, or `utils/` folders being used as dumping grounds
- A `components/` folder with 100+ unrelated components
- Features importing directly from another feature's internals (`features/a/components/X` imported from `features/b/`)
- Barrel `index.ts` files at every folder level
- Deep relative imports (`../../../../utils/foo`)
- Mirrored `__tests__/` tree separate from source
- A single `types.ts` or `constants.ts` at `src/` root
- `services/` folder with no DI framework to justify it
- PascalCase and kebab-case filenames mixed in the same project
- Presentational/container wrapper components that could be a hook
- **Next.js:** feature logic buried in `app/dashboard/_components/_lib/` instead of `src/features/`
- **Next.js:** `components/server/` and `components/client/` folders split by directive
- **Next.js:** fat `page.tsx` files doing fetching + state + UI instead of delegating to a feature
- **Next.js:** a top-level `src/actions/` folder bypassing feature isolation
- **Next.js:** a Turborepo monorepo for a single Next.js app
