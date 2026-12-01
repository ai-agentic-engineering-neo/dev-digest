---
name: frontend-architecture
description: "Frontend architecture and code organization for React / Next.js App Router apps, with the concrete map of this repo's `client/`. Use whenever you decide WHERE code goes or HOW a module is split: creating a component, hook, helper, util, constant, type or API call; moving or promoting code between a route and shared folders; naming files and folders; adding or reviewing `index.ts` barrels; deciding where business logic lives (component vs hook vs pure function vs server); reviewing a PR for structure, import direction or duplication. Trigger even when the user just says 'add a component', 'extract this', 'where should this live', 'refactor this page', 'clean up helpers', or asks about feature folders, colocation, FSD, bulletproof-react, utils vs helpers, or barrel files. Not for render correctness, hooks rules, styling or Next.js file conventions: those live in react-best-practices and next-best-practices."
metadata:
  version: "1.1.0"
  updated: "2026-11-29"
  sources: "README.md (same folder)"
  adr: "docs/adr/0002-frontend-architecture-for-client.md"
---

# Frontend architecture & code organization

This skill answers one question: **where does this code go, and what shape should the module have?**
It does not cover how to write a correct component (→ `react-best-practices`), Next.js special
files and RSC rules (→ `next-best-practices`), or tests (→ `react-testing-library`).

The rules come from a comparison of official docs and widely used guides (Next.js, React, FSD,
bulletproof-react, Kent C. Dodds, Josh Comeau, TkDodo and others). Tags like `[NX]` point to
the source list in [README.md](README.md). When sources disagree, the rule says which side this
repo takes and why, so you can explain a choice instead of just asserting it.

For worked placement examples, read [references/placement-examples.md](references/placement-examples.md).
For the arguments behind the contested rules (feature vs function folders, barrels, utils vs helpers),
read [references/tradeoffs.md](references/tradeoffs.md). The decision record is
`docs/adr/0002-frontend-architecture-for-client.md`.

**Automated check.** `client/src/lib/architecture.test.ts` enforces the mechanical rules: import
direction, no cross-route imports, the `@/` alias across folders, no `export *` in index files, and
no stray default exports. After moving or adding files, run it from `client/`:
`pnpm test src/lib/architecture.test.ts`. A failure lists `file → import`. Fix the placement,
don't add an exception. Placement judgment (which level, naming by topic, pure domain functions) is
not testable, so it stays with you and the review.

---

## Core principles (sources agree)

1. **Colocate by default.** Code lives next to its only consumer and moves up only when a
   second consumer appears. Things that change together stay together. `[KCD] [RW] [BP] [R-FAQ] [NX]`
   *Why:* code that is far from its use outlives its use. Early extraction to a shared `utils/`
   creates orphans and guesses at abstractions that never materialize.
2. **Shared code knows nothing about features.** Imports flow one way: route → shared components →
   lib → vendor. Feature or route code never imports a sibling feature. `[BP] [FSD]`
   *Why:* one-way dependencies keep any piece deletable and keep refactors local.
3. **Name modules by what they are for, not by what kind of thing they are.** `format.ts`,
   `github-urls.ts` say what's inside. `utils.ts` and `helpers/` become dumps. `[FSD] [SS]`
4. **Consistency beats the "right" scheme.** Follow the existing convention of the area you touch,
   even where this skill would pick differently for a green field. `[NX] [R-FAQ]`
   *Why:* a codebase with two conventions costs more to navigate than one with a mediocre convention.
5. **Shallow trees.** Aim for 3–4 folder levels below `src/`. Don't add a folder for a single file
   that has no companions. `[R-FAQ]`

---

## Decision: where does new code go?

Walk these questions in order and stop at the first "yes".

| # | Question | Put it in |
|---|---|---|
| 1 | Is it a Next.js special file (`page`, `layout`, `loading`, `error`, `route`)? | The route folder in `app/`, kept thin (see `next-best-practices`) |
| 2 | Does it call the HTTP API? | A query/mutation hook in `src/lib/hooks/<domain>.ts` built on `apiFetch` |
| 3 | Is it used by exactly one component? | That component's folder: `Name.tsx`, `helpers.ts`, `constants.ts`, `types.ts`, `hooks/useX.ts` |
| 4 | Is it used by several components of **one route**? | `app/<route>/_components/` (component) or a module in the route's nearest shared ancestor |
| 5 | Is it used by **two or more routes**? | `src/components/<kebab-name>/` (UI) or `src/lib/<topic>.ts` (logic) |
| 6 | Is it a domain-free visual primitive (button, badge, layout piece)? | The design system `src/vendor/ui` (check that it isn't there already) |
| 7 | Is it a wire contract (request/response shape)? | `@devdigest/shared` (Zod), applied to **both** vendored copies (see root `CLAUDE.md`) |

**Promotion rule.** Move code up the moment a second consumer needs it, and not before.
Move it to the *nearest common ancestor* of its consumers, not straight to the global level.
When you promote, update every import, keep the tests next to the code, and delete the old location.
Don't leave a re-export shim behind. `[RW] [KCD]`

**Demotion rule.** If shared code is down to one consumer, it may move back next to that consumer.
Do it only when you are already touching that area. Don't do it as a drive-by.

---

## Components: splitting and layout

- **One exported component per file.** Small private subcomponents used only by that file may
  stay in it. `[AB]`
- **Folder per component when it has companions** (test, helpers, constants, styles, subcomponents).
  Folder name = component name (`FindingCard/FindingCard.tsx`). `[JC] [RW]`
- Subcomponents used only by one parent go in the parent's folder (in a nested `_components/`
  when there are several). Promote them by the rule above.
- Split a component when it mixes concerns (data wiring + layout + domain rules), not merely by
  line count. The usual seam: a hook owns data and state, pure helpers own domain rules, and the
  component renders. See [Business logic](#business-logic-where-it-lives).
- **Don't organize app code by Atomic Design levels** (`atoms/`, `molecules/`). Brad Frost presents
  it as a mental model for design systems, not a folder scheme. `[ATOM]`
- **Don't split into "container" and "presentational" components as a rule.** Dan Abramov retracted
  that advice in 2019, and hooks now do that job. `[DA]`

## Constants

- A constant lives at the level of its consumers: `constants.ts` in the component folder, or a topic
  module in `src/lib/` when it is shared. There is no global `constants.ts` dump. `[BP] [FSD] [JC]`
- Module-level immutable values use `CONSTANT_CASE` (`AUTO_EXPAND_MAX_LINES`, `HUNK_HEADER_RE`).
  Use `as const` for literal lists and maps. Export individual `const`s, not a namespace object or
  class. Never `export let`. `[G]`
- Declare constants outside component bodies. This is also a render-stability concern
  (`react-best-practices`).
- **What is not a constant:**
  - user-visible text → `messages/en/<area>.json` (next-intl);
  - environment values → read once in the module that owns them (`NEXT_PUBLIC_API_BASE` lives in `lib/api.ts`);
  - colors and spacing → `@devdigest/ui` CSS variables.
- For a runtime list of an enum from `@devdigest/shared`, write a local literal
  `as const satisfies readonly Severity[]`. Don't value-import from the shared barrel: it breaks
  the Next build (see `client/insights.md`).

## Helpers vs utils vs lib

The sources disagree on these names (see `tradeoffs.md`). This repo uses these definitions:

| Kind | Definition | Lives in | Example |
|---|---|---|---|
| **helper** | Pure function that knows this product's domain (findings, severities, PRs, diffs, runs) | `helpers.ts` next to its consumer; when shared, a topic module in `src/lib/` | `parsePatch` in `components/diff-viewer/helpers.ts` |
| **util** | Pure, domain-free function you could copy into another project | A topic module in `src/lib/` (`format.ts`) | `formatUsd` |
| **lib module** | Configured wrapper or infrastructure around a library or platform (API client, providers, i18n) | `src/lib/<topic>.ts(x)` | `api.ts`, `providers.tsx`, `toast.tsx` |

Rules:
- Helpers and utils are **pure**: no React, no `fetch`, no global state. If a function needs
  hooks, it is a hook (`useX`). If it needs the network, it belongs in a `lib/hooks` file.
  `[R-HOOKS] [JQ]`
- Name a shared module after its topic (`format.ts`, `github-urls.ts`, `model-label.ts`).
  **Don't create new `utils.ts`, `utils/`, `helpers/` or `common/` at the top level.** `[FSD] [SS] [KCD]`
- A file named `helpers.ts` is fine *inside a component folder*: there its scope is obvious.
- Each pure helper or util with branching logic gets a unit test next to it
  (`helpers.test.ts`, `format.test.ts`).

## Business logic: where it lives

The layering that works here, from Juntao Qiu's view / view-model / domain / gateway model `[JQ]`:

| Layer | Holds | DevDigest location |
|---|---|---|
| View | JSX, event wiring, loading/empty/error branches | `Name.tsx` |
| View-model | State, effects, combining queries, calling helpers | Component-local `hooks/useX.ts`, or the component itself while it stays small |
| Domain | Rules: filtering, sorting, grouping, cost/severity math, diff parsing | Pure functions in `helpers.ts` / `src/lib/<topic>.ts` |
| Data access | HTTP calls, query keys, cache invalidation, SSE | `src/lib/api.ts` + `src/lib/hooks/<domain>.ts` |

- A component should read as "get data, apply domain functions, render". When it contains a rule you
  would want to unit-test, extract that rule into a pure function. `[JQ] [BP]`
- Extract a custom hook for stateful logic serving a concrete purpose (`useFindingFilters`), not to
  wrap a single `useState`, and not as a generic `useMount`. Only functions that call hooks get
  the `use` prefix. `[R-HOOKS]`
- **Server state is not app state.** API data lives in TanStack Query. Don't copy it into
  `useState`, context or a store. Client UI state stays as low in the tree as it can. Filters and
  pagination worth sharing or bookmarking go in the URL. `[TQ] [KCD] [BP]`
- Context is for dependency injection (theme, toasts, repo context). Mount providers as deep as
  possible. `[KCD] [NX]`
- **No Server Actions and no Data Access Layer in `client/`.** The backend is a separate Fastify API,
  which is Next.js's "HTTP APIs" approach, and Next.js advises against mixing data-fetching approaches.
  Business rules that need to be authoritative belong in `server/`, not in the UI. `[NX-SEC]`
- `'use client'` goes on the interactive files that need it, as low as practical. Server-rendered
  parents pass client components data or `children`. `[NX-RSC]`

## Types

- Wire contracts come only from `@devdigest/shared` and are imported with `import type`.
  Don't redeclare an API shape locally.
- Props types and local unions live in the component file. A sibling `types.ts` is for types
  shared inside the folder. `[JC]`
- Types shared across routes and not part of the wire contract go in the topic module that owns
  them. `src/lib/types.ts` is the existing re-export facade for contract types.
- Avoid a top-level `types/` dump: name by purpose. `[FSD]`

## API layer

- `src/lib/api.ts` (`apiFetch`, `ApiError`) is the only place that calls `fetch`.
- One file per backend domain in `src/lib/hooks/` (`reviews.ts`, `agents.ts`, …). It holds the query
  keys, the queries and the mutations for that domain. Components import hooks, never `apiFetch`. `[BP] [TK-KEYS]`
- Keep that domain's query keys together, ideally as one key factory object, so invalidation
  targets are discoverable. Don't create a global `queryKeys.ts`. `[TK-KEYS]`
- Mapping a raw response to a UI shape is a helper (pure), called from the hook's `select` or from
  the component.

## Naming files and folders

The existing `client/` convention:

| Thing | Convention | Example |
|---|---|---|
| Component folder and file | PascalCase | `_components/FindingCard/FindingCard.tsx` |
| Shared component folder (in `src/components/`) | kebab-case, PascalCase file inside | `components/run-cost-badge/RunCostBadge.tsx` |
| Hook file | `useCamelCase.ts` | `hooks/useGlobalShortcuts.ts` |
| Companion files in a component folder | lowercase role names | `helpers.ts`, `constants.ts`, `styles.ts`, `types.ts`, `index.ts` |
| Topic module in `lib/` | kebab-case | `github-urls.ts`, `model-label.ts` |
| Test | `<file>.test.ts(x)` beside the file | `FindingCard.test.tsx`, `format.test.ts` |

- **Named exports** for everything except where Next.js requires a default export (`page`, `layout`,
  …) or a library does (`i18n/request.ts` for next-intl). `[G]` That includes `index.ts`:
  no `X as default` re-exports. *Why:* a named import fails loudly when the symbol is renamed or
  missing, while a default import silently binds whatever the file exports.
- Import across folders through the `@/` alias, not through long `../../../..` chains.
  Inside one component folder, use relative sibling imports (`./helpers`).

## Barrel files (`index.ts`)

The repo's position: **narrow public-API index files only.** `[FSD] [TK-BARREL] [BP]`

- A component folder may have an `index.ts` that re-exports its public surface **by name**:
  `export { DiffViewer } from "./DiffViewer"; export type { DiffCommentApi } from "./comments";`
- **Don't write `export *`** in new index files, and don't create aggregating barrels that collect
  many modules. They pull whole module graphs into every import, slow dev and tests, and hide
  circular imports. A value import through the `@devdigest/shared` barrel has already broken the
  Next build once. `[MH] [VC] [TK-BARREL]`
- Inside a folder, never import your own `index.ts`: import the sibling file. This avoids cycles.
- For data hooks, prefer the domain file (`@/lib/hooks/reviews`) in new code. The aggregating
  `@/lib/hooks` barrel exists and stays. Don't rewrite it as a drive-by.
- `@devdigest/ui` is consumed through its barrel by design (`client/CLAUDE.md`). Leave that as is.

## Tests next to code

- A unit or component test sits beside the file it covers (`Name.test.tsx`, `helpers.test.ts`). `[KCD] [BP]`
- Shared test setup lives in `src/test/`. Browser journeys live in the separate `e2e/` package.
- When you promote a module, its test moves with it.

---

## `client/` map (as of 2026-11-29)

```
client/src/
  app/<route>/page.tsx                 thin: params → hooks → components
  app/<route>/_components/<Name>/      private to this route (and its child routes)
      Name.tsx  Name.test.tsx  index.ts
      helpers.ts  constants.ts  styles.ts  types.ts   (only those it needs)
      hooks/useX.ts                    component-local hooks
      _components/<Sub>/               subcomponents only this one uses
  components/<kebab-name>/             UI shared by 2+ routes (app-shell, diff-viewer, run-cost-badge)
  lib/api.ts                           the only fetch
  lib/hooks/<domain>.ts                TanStack Query hooks per API domain
  lib/<topic>.ts(x)                    shared pure modules and providers (format, github-urls, theme)
  vendor/ui                            design system @devdigest/ui: domain-free, never imports app code
  vendor/shared                        Zod contracts @devdigest/shared: `import type` only
  test/                                shared test setup
client/messages/en/*.json              UI strings
```

**Import direction** (allowed →): `app/**` → `components/**` → `lib/**` → `vendor/**`.
- `vendor/**` imports nothing from `app`, `components` or `lib`.
- `lib/**` doesn't import `components` or `app`.
- `components/**` doesn't import `app`.
- A route may import its own `_components` and those of its **ancestor** segments, never a
  sibling's or a descendant's. Promote instead.

`src/lib/architecture.test.ts` checks all of these (see **Automated check** at the top). The only
allowed exception is the pre-existing aggregating barrel `lib/hooks/index.ts` (`EXPORT_STAR_ALLOWED`).
Example of a real promotion: `SEVERITY_LEVELS` was read by the PR list from the child route's
`FindingsPanel/helpers`, so it moved to `lib/severity.ts`.

---

## Structure review checklist

Use this when reviewing a diff, or before finishing your own change:

- [ ] Every new file sits at the lowest level that serves all its consumers (no premature `lib/`, no
      copy-paste across routes instead of promotion).
- [ ] No import goes against the direction above. No route imports a sibling route's `_components`.
- [ ] No new `utils.ts` / `helpers/` / `common/` / `types/` at the top level. Shared modules are named by topic.
- [ ] Domain rules sit in pure functions with tests, not inline in JSX or effects.
- [ ] No `fetch` outside `lib/api.ts`. API data isn't copied into local state or context.
- [ ] Constants are `CONSTANT_CASE`, outside components, and not user-visible strings.
- [ ] New `index.ts` files use named re-exports only. There are no self-imports through `index`.
- [ ] Named exports (except Next.js special files). `@/` alias across folders.
- [ ] Tests moved together with promoted code.
- [ ] `pnpm test src/lib/architecture.test.ts` passes (run it from `client/`).
