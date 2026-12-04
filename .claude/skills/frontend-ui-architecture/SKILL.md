---
name: frontend-ui-architecture
description: "Frontend UI architecture and code organization for React and Next.js App Router apps: where components, hooks, constants, helpers/utils, types, business logic, data fetching and API calls should live; how to split components; import direction and module boundaries; barrel files; naming; server/client boundary placement. Use this skill whenever you create a new component, page, hook or module in a React/Next.js frontend; decide where a piece of code belongs; move or extract code (\"pull this logic out\", \"this file is too big\", \"where should this go\"); review a frontend PR for structure; or plan a frontend refactor or folder layout — even if the user never says the word \"architecture\". Not for performance tuning, styling, or testing technique (see react-best-practices, next-best-practices, react-testing-library)."
metadata:
  version: "1.0.0"
  updated: "2026-12-02"
---

# Frontend UI Architecture

Rules for **where code lives and how it is split** in a React / Next.js (App Router)
frontend. This skill is about structure only: how fast the code runs, how it is styled
and how it is tested are covered elsewhere (see "Related skills").

The rules come from a survey of ~70 sources (react.dev, Next.js docs, bulletproof-react,
Feature-Sliced Design, Kent C. Dodds, TkDodo, Josh Comeau, Robin Wieruch, Developer Way,
martinfowler.com). The full source list and the reasoning behind contested choices are in
[README.md](README.md).

## Reference files — read when relevant

| File | Read when |
|---|---|
| [references/nextjs-app-router.md](references/nextjs-app-router.md) | Working in a Next.js `app/` directory: thin pages, `'use client'` placement, server data models, Server Actions / Route Handlers, providers, a separate backend |
| [references/layering-examples.md](references/layering-examples.md) | Extracting business logic or data access out of a component, or building a feature's data layer (before/after code) |
| [references/enforcement.md](references/enforcement.md) | Setting up or changing lint rules for import boundaries, cycles, file naming |
| [references/devdigest.md](references/devdigest.md) | Working in the DevDigest `client/` package: concrete paths, current conventions, known gaps |

---

## 1. The core idea: kind × scope

Every piece of frontend code has a **kind** (what it is) and a **scope** (who uses it).
Its location follows from those two. Ask both questions before creating a file.

**Kind** (what it is):

| Kind | Examples | Rule of thumb |
|---|---|---|
| View | JSX, layout, conditional rendering | Components. Keep them focused on rendering. |
| UI state | open/closed, selected tab, form draft | `useState`/`useReducer` in the lowest component that owns it |
| Server data | lists, entities, anything the backend owns | A query hook in the data layer — never `fetch` in a component or `useEffect` |
| Data mapping | API response → UI shape, DTO → model | Next to the fetcher (mapper or `select`), not inside components |
| Domain logic | validation, derived status, permissions, scoring, sorting rules | Pure functions with **no React imports**, unit-testable |
| Workflow | multi-step action with branching (check → upload → create → notify) | A plain async function (a "use case") that receives its dependencies; a hook wires it in. Only when real branching exists. |
| Constants | enums, maps, limits, keys | Smallest scope that uses them (see §5) |
| Infrastructure | API client, query client, i18n, analytics setup | `lib/` — configured wrappers around third-party libraries |

**Scope** (who uses it) — the promotion ladder:

1. **Inside the file** — a private function or const in the component file. The default.
2. **Component folder** — sibling files next to the component (`helpers.ts`, `constants.ts`, …)
   and private children in `_components/`.
3. **Route** — used by several components of one route: `app/<route>/_components/`, `app/<route>/_lib/`.
4. **Feature / domain** — used by 2+ routes in the same business domain: `src/features/<domain>/`.
5. **Shared** — domain-free and used across features: `src/components/` (UI), `src/hooks/`,
   `src/utils/`, `src/lib/`, `src/config/`, `src/types/`.

Why this order: code that changes together should live together ("place code as close to
where it's relevant as possible" — Kent C. Dodds). Shared folders are expensive. Everything
in them needs a stable API, and nobody dares delete it. So code earns its way up.

**Promotion rules**
- Promote when the **second consumer** appears, not when you imagine one. Duplication is
  cheaper than the wrong abstraction (AHA, Sandi Metz).
- **Move, don't copy.** Then update every import.
- Promote to the **lowest common level** of all consumers. Two components in one route
  → route `_lib/`, not global `utils/`.
- Demote or delete when the last consumer goes away. A shared module with one user is a
  smell in reverse.
- A shared module must not import from a feature or a route. If it needs to, it isn't
  shared yet.

---

## 2. Component folder convention

Every non-trivial component gets its own **PascalCase folder**, named after the component.
Its private pieces live inside the folder.

```
AgentCard/
├── AgentCard.tsx        # the component (named export, same name as folder)
├── AgentCard.test.tsx   # colocated test
├── index.ts             # one line: export { AgentCard } from "./AgentCard";
├── constants.ts         # constants used only by this component (and its children)
├── helpers.ts           # pure, component-specific functions (no React)
├── styles.ts            # colocated styles (or AgentCard.module.css)
├── types.ts             # only if types are shared between files in this folder
├── useAgentCard.ts      # only if the component's logic is big enough to extract
└── _components/         # private children, same convention recursively
    └── ModelChip/
```

- Create a sibling file only when it has content. Don't scaffold empty `types.ts` files.
  A tiny component can stay a single `.tsx` file inside its folder.
- `_components/` children are **private**: only the parent folder imports them. If something
  outside needs a child, promote the child (§1). Don't reach into it.
- Import a component **through its folder** (`./AgentCard`), not its internals
  (`./AgentCard/helpers`). The folder is the component's public surface.
- `helpers.ts` holds pure functions. If a function needs hooks, it's a hook (`useX.ts`).
  If it touches the network, it belongs in the data layer.

## 3. When and how to split a component

Split when one of these is true. Each one is a real reason, not a line count:
- **A separate concern**: one part owns its own state, effects or data that the rest doesn't need.
- **A different reason to change**: e.g. a header that changes with design, and a table
  that changes with the domain.
- **Reuse**: a second consumer exists now (§1).
- **A boundary**: one part must be a Client Component and the rest can stay server-side
  (Next.js), or one part should load lazily.
- **Readability**: the render body has clearly named sections and you scroll to follow it.
  Around 200–250 lines is a signal to look, not a hard limit.

How to split well:
- **Extract top-down.** Build the page/feature first, then pull out pieces when one of the
  reasons above shows up (Developer Way). Don't design a component library up front.
- **Logic out, view in.** When a component is mostly state and handlers, move them into a
  colocated `useThing()` hook. The component then reads as "call hook, render JSX". This is
  what container/presentational meant; hooks do it without an extra component layer.
- **Avoid prop explosion.** If a shared component grows boolean props for every caller
  (`showHeader`, `compact`, `variant2`…), hand control to the caller with `children`,
  slots or compound components (`<Tabs><Tabs.List/>…`) instead of adding flags.
- **Pass data, not knowledge.** Children get the minimal props they render, not whole
  entities "just in case". This keeps them reusable and, in Next.js, keeps server data
  from leaking into the client bundle.

## 4. Where logic lives (the layers)

Think of the frontend as three layers (Fowler's presentation–domain–data). Dependencies
point **down only**:

```
view        components, pages            → may use hooks, domain functions, constants
  ↓
hooks       useX(): wire state + data    → may use data layer, domain functions
  ↓
domain      pure functions / models      → no React, no fetch; plain TS
data        API client, fetchers,        → no React components; query hooks may live
            mappers, query hooks           here or beside the feature
```

- **Components never call `fetch`** and don't build URLs. They call a data hook
  (`useAgents()`) or receive data as props.
- **Every server query is wrapped in a named hook** (`useAgent(id)`), and its key + fetcher
  live in one place per feature. Components never write `useQuery({ queryKey: [...] })`
  inline. This gives one place to change a key, a transform or a cache setting (TkDodo).
- **Server data stays in the query cache.** Don't copy it into `useState` or a global store.
  Derive from it during render. UI state and server state are different buckets.
- **Domain rules are plain functions** (`isReviewBlocking(findings)`,
  `severityRank(level)`), placed at the scope of their consumers. They are the easiest code
  to test and the most valuable to keep out of JSX.
- **Map API shapes at the edge.** If the backend shape differs from what the UI needs,
  convert it in the fetcher or in `select`. Don't sprinkle `?.`/fallbacks across components.
- **Use cases only when earned.** A plain request needs no use-case layer. Add one when a
  user action runs several steps with branching and error paths, so that the branching
  can be unit-tested without React.
- **No derived state in Effects.** Compute derived values during render. Effects are for
  syncing with external systems (react.dev, "You Might Not Need an Effect").

Before/after code for each of these: [references/layering-examples.md](references/layering-examples.md).

## 5. Constants, helpers, utils, lib, types

**Constants** go at the smallest scope that uses them:
- one component → top of the file, or `constants.ts` in the component folder;
- one feature → `features/<domain>/constants.ts`;
- app-wide values and environment config → `src/config/` (read `process.env` /
  `NEXT_PUBLIC_*` in one module, export typed values, never read env all over the code).

Style rules for constants:
- `CONSTANT_CASE` for module-level values that never change. Use `as const` for literal
  tuples/maps, and derive types from them (`type Severity = typeof SEVERITIES[number]`)
  rather than keeping two lists.
- No magic strings or numbers repeated across files. A repeated literal with meaning is a constant.
- **UI text is not a constant.** User-facing strings go through i18n messages.
- Query keys, routes and storage keys are constants too. Keep each kind in one place.

**helpers vs utils vs lib** — three different things, often mixed up:

| Name | What belongs | Where |
|---|---|---|
| `helpers` | Project- or domain-specific pure functions (`modelColor(model)`, `formatFindingTitle`) | With their owner: component folder, route `_lib/`, or feature folder |
| `utils` | Generic, domain-free functions you could publish as a tiny package (`clamp`, `formatBytes`) | `src/utils/`, **one purpose per file**, named by purpose (`format-bytes.ts`) |
| `lib` | Configured wrappers around third-party libraries and infrastructure (API client, query client, i18n setup) | `src/lib/` |

- A file or folder you can only name `utils`, `helpers`, `common` or `misc` at a shared
  level has no clear purpose. Name it by what it does. A dumping-ground `utils.ts` is the
  most common structural smell (FSD, Xebia).
- Domain logic is not "utils". `calculateReviewScore` belongs to the review feature,
  even if it's a pure function.

**Types**: colocate a type with its single user. Put it in `types.ts` when several files
in the same folder share it. Backend contract types come from the shared contracts
package, not from re-declared copies. Don't keep one global `types.ts` for everything.

## 6. Imports and boundaries

- **Dependencies flow one way: shared → features → routes/app.** Shared code never imports
  a feature; a feature never imports a route.
- **Features don't import each other.** When a page needs two features, the page (or a
  route-level component) composes them and passes data between them as props.
- **Route `_components`/`_lib` are private to that route.** Another route importing from
  them is a cross-boundary import: promote the code instead.
- **No deep imports into another module's internals.** Import a component through its
  folder (`@/components/StatusBadge`), not `…/StatusBadge/helpers`.
- **Use the `@/` alias across boundaries** and relative paths only inside the same folder
  tree. `../../../../lib/x` is a sign the import crosses a boundary and should use the alias.
- **No circular imports.** A cycle usually means two modules share a concept that wants its
  own module.

**Barrel files.** Allowed: a **single-entry `index.ts`** that forwards one component or
module folder (`export { AgentCard } from "./AgentCard";`). Not allowed in app code:
**aggregate barrels** that re-export many modules (`export * from "./a"; export * from "./b"`).
Import those modules directly (`@/lib/hooks/agents`). The reason: aggregate barrels make
every import load every re-exported module, slow down dev servers and tests, and create
import cycles (TkDodo, Atlassian: −68 to −75% modules/build time after removing them).
Aggregate barrels belong only at real package boundaries (a published or vendored library).

Lint configs that enforce this: [references/enforcement.md](references/enforcement.md).

## 7. Naming

- Components: **PascalCase** file and folder matching the exported name (`AgentCard/AgentCard.tsx`).
  Use named exports, so renames and "find references" work.
- Hooks: `useThing`, in `useThing.ts` (or the feature's data file such as `agents.ts` for query hooks).
- Role files inside a component folder have fixed lowercase names: `constants.ts`,
  `helpers.ts`, `styles.ts`, `types.ts`, `index.ts`.
- Other modules (utils, lib, feature files): **kebab-case** named by purpose
  (`format-cost.ts`, `github-urls.ts`).
- Folders that are *not* components (features, routes, groups of modules): kebab-case
  (`repo-intel/`, `app-shell/`). Within one directory level, use one style only.
- Feature and domain folders use **business names** (`reviews`, `agents`), not technical
  ones (`helpers`, `managers`). The tree should say what the app does.
- Whatever the convention, consistency beats preference: enforce it with lint.

## 8. Next.js App Router (summary)

Details and rationale: [references/nextjs-app-router.md](references/nextjs-app-router.md).

- **`app/` is the routing layer.** `page.tsx` is thin: read params, compose views/features,
  optionally prefetch. Feature UI lives in `_components/` (route-private) or `src/features/`.
- **`'use client'` marks the entry of a client subtree**, as low as possible. It is a module-graph
  boundary, not a label: everything a client module imports becomes client code. Pass server
  content as `children` instead of importing it.
- **Pick one data-access model and write it down**: HTTP calls to a separate backend, a
  server-only Data Access Layer, or (prototypes only) queries in components. Don't mix them.
- **Server-only code** (secrets, env, DB, privileged API calls) lives in modules that start
  with `import 'server-only'` and return minimal DTOs.
- **Reads** go in Server Components or the client query cache. **Mutations** go through Server
  Actions or `useMutation`. **Route Handlers** are for public HTTP endpoints, webhooks and
  proxies. Don't call your own Route Handlers from Server Components, and don't use Server
  Actions to fetch data.
- **Auth checks live in the data layer and in every Server Action**, not only in a layout or in `proxy.ts`/middleware.
- **Providers go on the narrowest subtree** that needs them. `QueryClientProvider` lives in a
  `'use client'` `providers.tsx`.
- **Query keys and options shared by server and client** live in one module per feature,
  and that module imports neither server-only nor client-only code.

---

## 9. How to apply this skill

**When writing new code**
1. Classify each new piece by kind and scope (§1). If unsure about scope, pick the lowest
   level. Promoting later is cheap; demoting is not.
2. Follow the folder convention (§2) and naming (§7).
3. In the summary to the user, state where each new file went and why in one line each
   (e.g. "`helpers.ts` in `FindingCard/` — only FindingCard uses it").

**When moving or refactoring code**
1. Move in small steps that keep behaviour identical: move the code, update the imports,
   run typecheck and tests, then continue.
2. Prefer **move** over copy-and-delete-later. Search for every importer
   (`grep -r "from '.*OldPath'"`) before deleting.
3. Don't mix a structural move with behaviour changes in the same step. A reviewer has to
   be able to trust that "moved" means "unchanged".

**When reviewing code for structure**, check:
- [ ] Does any component `fetch`, build URLs, or call `useQuery` with an inline key?
- [ ] Is domain logic (rules, mapping, scoring) inside JSX or a component body instead of a pure function?
- [ ] Is server data copied into `useState`/a store, or derived in `useEffect`?
- [ ] Is anything placed at a wider scope than its consumers (shared code with one user)?
- [ ] Does anything import another route's `_components`, another feature, or a component's internals?
- [ ] Is there a new aggregate barrel, a `utils.ts` dumping ground, or a vaguely named module?
- [ ] Are constants duplicated, magic strings repeated, or UI text hardcoded?
- [ ] Next.js: is `'use client'` higher than needed? Is server-only code importable from the client? Are auth checks only in layouts?

Report each finding as: `file:line` — what is wrong — where it should go and why (cite the rule section).

## Anti-patterns at a glance

| Smell | Why it hurts | Fix |
|---|---|---|
| `fetch`/`useEffect` data loading in components | Duplicated loading/error logic, no cache, race conditions | Query hook in the data layer (§4) |
| Business rules inside JSX | Untestable, duplicated across components | Pure domain function at the right scope (§4) |
| `src/utils.ts` / `helpers/` dumping ground | Nobody owns it; it can't be deleted; hides coupling | Split by purpose; move domain code to its feature (§5) |
| Shared folder that imports a feature | Breaks one-way flow, causes cycles | Move the code down or invert the dependency (§6) |
| Aggregate `export *` barrel | Slow dev/test, import cycles | Direct imports; single-entry index only (§6) |
| Feature A importing feature B | Hidden coupling, refactors ripple | Compose at the page; promote the shared part (§6) |
| Premature shared component with 15 flags | Every caller pays for every other caller | Duplicate until the pattern is clear; then use composition (§1, §3) |
| `'use client'` on a page or layout "to make it work" | The whole subtree becomes client code | Push the directive down to the interactive leaf (§8) |
| Server data mirrored in local state | Stale data, double source of truth | Read from the query cache; derive during render (§4) |

## Related skills

- `react-best-practices`: component purity, hooks misuse, state patterns, performance.
- `next-best-practices`: Next.js mechanics such as file conventions, RSC boundary errors,
  data-fetching decision tree, directives, caching and bundling.
- `react-testing-library`: how to test the components and hooks this skill places.
- `typescript-expert`: type-level design of the modules.
