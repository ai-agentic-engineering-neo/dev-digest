---
name: frontend-ui-architecture
description: "UI architecture and code organization rules for the DevDigest web client (client/: Next.js 15 App Router, React 19, TanStack Query 5, next-intl). Decides where code goes: routes and thin pages, route-owned `_components/<Name>/` folders, shared `src/components`, the `@devdigest/ui` design system, constants, helpers vs `lib/` modules, data hooks and query keys, business logic, styles, i18n strings, import boundaries, and when to split or promote a component. Use this skill whenever you create, move, split, rename or review files under client/src: adding a page, a component, a hook, a constant or a helper, deciding where a function or type belongs, making a component reusable, or reviewing a PR's structure, even if the user never says 'architecture' or 'folder structure'. Not for performance, hook correctness or Next.js API details: those are react-best-practices and next-best-practices."
metadata:
  version: "1.0.0"
  updated: "2026-11-29"
  scope: "client/ only"
---

# Frontend UI architecture: DevDigest client

This skill answers one question: **where does this code go, and what may it import?**
It covers the DevDigest web client only. Sources and their verification status are in [README.md](README.md);
code templates are in [examples.md](examples.md).

Out of scope (use the linked skill instead): render correctness, effects, memoization and performance
([react-best-practices](../react-best-practices/SKILL.md)); RSC rules, async APIs, metadata, route handlers
([next-best-practices](../next-best-practices/SKILL.md)); how to write tests
([react-testing-library](../react-testing-library/SKILL.md)); schema design ([zod](../zod/SKILL.md)).

## Before you place anything

1. Read [client/CLAUDE.md](../../../client/CLAUDE.md) and [client/INSIGHTS.md](../../../client/INSIGHTS.md).
2. Look for an existing home before creating one. Search `src/lib/`, `src/components/` and `@devdigest/ui`
   for the helper, constant or component you are about to write: `lib/github-urls.ts`, `lib/format-cost.ts`,
   `lib/severity.ts` and the design-system tokens (`SEV`, `CAT`) already cover many cases.
   Duplicates are how drift starts (see "Known deviations").
3. Then use the placement table below.

## The layers

Code depends downwards only. A lower layer never imports from a higher one.

| Layer | Path | Owns |
|---|---|---|
| Route | `src/app/<route>/page.tsx`, `layout.tsx` | URL entry. Reads params, renders one view. No logic. |
| Route-owned UI | `src/app/<route>/_components/<Name>/` | Everything only this route (or its children) uses. |
| Shared app UI | `src/components/<kebab-name>/` | App components used by 2+ routes: `app-shell`, `diff-viewer`, `severity-count`. |
| Data access | `src/lib/api.ts` → `src/lib/hooks/<domain>.ts` | The only place that talks to the Fastify API. |
| Shared logic | `src/lib/<topic>.ts(x)` | Pure domain helpers, formatters, providers and contexts used across routes. |
| Design system | `src/vendor/ui` (`@devdigest/ui`) | Primitives, kit, charts, shell, tokens. No app knowledge. |
| Contracts | `src/vendor/shared` (`@devdigest/shared`) | Zod contracts and types. **Type-only imports** in client code. |

Why this shape: it is feature-first colocation (code lives next to the route that uses it, Kent C. Dodds,
Bulletproof React) with a one-way dependency rule (Bulletproof `shared → features → app`, FSD layers).
The `app/` tree stays a routing layer; private `_components` folders keep UI out of routing (Next.js
project-structure docs).

## Where does X go?

| You are adding | Put it in | Notes |
|---|---|---|
| A new screen | `app/<route>/page.tsx` that renders `<XView />` from `app/<route>/_components/XView/` | Page stays a few lines, like `app/agents/page.tsx`. |
| A component used by one route | `app/<route>/_components/<Name>/<Name>.tsx` | Folder per component, PascalCase. |
| A sub-component used only by one component | `<Parent>/_components/<Child>/` | Nest; do not hoist it to the route. |
| A component needed by a second route | Move to `src/components/<kebab-name>/` | See "Promote on the second use". |
| A generic, app-agnostic UI primitive | `@devdigest/ui` (`src/vendor/ui`, matching layer) | Only if it knows nothing about DevDigest data. |
| A constant used by one component | Top of that component file, or its `constants.ts` | `constants.ts` once there are several or tests need them. |
| A constant shared by a route's components | `app/<route>/constants.ts` | Example: `app/repos/[repoId]/pulls/constants.ts`. |
| A constant shared across routes | `src/lib/<topic>.ts` next to the logic it belongs to | Example: `SEVERITY_LEVELS` in `lib/severity.ts`. No global `constants.ts` dumping ground. |
| Colours, severity or category display | `@devdigest/ui` tokens (`SEV`, `CAT`, CSS vars) | Never re-declare token maps locally. |
| Env / API base URL | `src/lib/api.ts` (`API_BASE`) | Nothing else reads `process.env`. |
| A pure function used by one component | That component's `helpers.ts`, test in `helpers.test.ts` | Takes data, returns data. No React, no fetch. |
| A pure function used across routes | `src/lib/<topic>.ts` with `<topic>.test.ts` | Name the file by topic (`format-cost.ts`), never `utils.ts`. |
| A UI hook used by one component | `<Name>/use<Thing>.ts` (or `<Name>/hooks/` if several) | Example: `components/app-shell/hooks/`. |
| A hook that fetches or mutates server data | `src/lib/hooks/<domain>.ts` | Never `fetch` or `api.*` inside components. |
| Query keys | Key factory at the top of `lib/hooks/<domain>.ts` | See "Data layer". |
| Styles for a component | `<Name>/styles.ts` exporting `s` | CSS variables only (`var(--border)`), no hex colours. |
| User-facing text | `messages/en/<namespace>.json`, read with `useTranslations` | No hardcoded UI strings. Reuse `common.json`. |
| A type from the API | Import from `@devdigest/shared` with `import type` | Never redefine a contract type locally. |
| A component-only type | In the component file, or `<Name>/types.ts` when shared inside the folder | |
| React context / provider | `src/lib/<name>.tsx` (like `repo-context.tsx`, `theme.tsx`) | Wire it in `lib/providers.tsx`. |
| A component test | `<Name>/<Name>.test.tsx` beside the component | |

## Component folder anatomy

```
_components/FindingCard/
├── FindingCard.tsx        # the component; named export
├── FindingCard.test.tsx   # colocated test
├── index.ts               # forwarder: export { FindingCard, FindingCard as default } from "./FindingCard";
├── constants.ts           # optional: component constants
├── helpers.ts             # optional: pure functions (+ helpers.test.ts)
├── styles.ts              # optional: `export const s = { ... }`
├── use<Thing>.ts          # optional: UI hook only this component uses
└── _components/           # optional: private sub-components, same anatomy
```

Create only the files you need. `index.ts` is a one-line forwarder to the folder's single public component;
it is the folder's public API, not a re-export hub. Shared components in `src/components/<kebab-name>/`
use the same anatomy.

## Splitting components

Split when a part has its own reason to change, not to hit a line count:

- **Route vs view.** `page.tsx` reads params and renders a view. Layout, state and data live in the view.
- **Logic vs markup.** Move state machines, derived data and event logic into a hook (`use<Thing>.ts`) and
  pure computations into `helpers.ts`. The component then reads as intent, not implementation
  (react.dev "Reusing logic with custom hooks"; headless component pattern, martinfowler.com).
  Custom hooks replace the old container/presentational split.
- **Distinct UI regions.** A tab, a drawer section or a row that has its own state or props becomes a
  sub-component in `_components/` (like `RunTraceDrawer/_components/*`).
- **Data shape.** One component per piece of the data model (react.dev "Thinking in React").

Signals that a split is due: the file passes ~200 lines, the props list passes ~5–7, or the test needs
to mock things unrelated to what it checks. Do not split a small, cohesive component just to have more files.

## Business logic

The client renders what the API decides. Decisions that change persisted data or must match server behaviour
(review status, finding verdicts, cost) belong to `server/` or `reviewer-core/`; the client reads the result.

Client-side logic has three homes, from most to least reusable:

1. **Pure functions** in `helpers.ts` or `lib/<topic>.ts`: filtering, sorting, grouping, formatting,
   label building. Testable without React. Example: `filterAgents`, `countBySeverity`, `lineLabel`.
2. **Hooks** that combine data hooks, URL state and pure functions for a screen.
3. **Components** that call hooks and render. Keep conditions in JSX simple; name complex ones in a helper.

## Data layer

- `lib/api.ts` is the only HTTP client. `lib/hooks/<domain>.ts` wraps it in TanStack Query hooks, one file
  per API domain (`agents`, `reviews`, `trace`, `repo-intel`, `core`). Components only call these hooks.
- **New code:** define one query key factory per domain file and use it for every `queryKey` and
  `invalidateQueries` in that domain (TkDodo, "Effective React Query Keys"). Keys go from generic to
  specific so a prefix invalidates a whole branch. Template in [examples.md](examples.md).
- When you add a factory to a domain that already has inline keys, migrate every use of that key prefix
  in the same change (grep the string, including `invalidateQueries` in other files). Mixing old and new
  key shapes makes invalidation silently miss.
- Import hooks from the domain file (`@/lib/hooks/reviews`) in new code.
- Server state stays in TanStack Query. Do not copy query data into `useState`. UI state stays local and is
  lifted only to the closest common parent; shareable UI state (filters, tabs) goes into the URL search params,
  as the PR list does with `?status`.

## Imports and boundaries

- Direction: `app/` → `components/` → `lib/` → `@devdigest/ui`, `@devdigest/shared`. Never the reverse.
- A route never imports another route's `_components`. If two routes need it, promote it.
- A shared component in `src/components/` never imports from `src/app/`.
- `@devdigest/ui`: import from the package root only, never from a layer file.
- `@devdigest/shared`: `import type` only. Runtime imports break `next dev` (see client/INSIGHTS.md).
- Use the `@/` alias for anything outside the current component folder. Use `./` only inside it.
  `../../../../lib/...` chains break on every move.
- Do not add new barrel files (`index.ts` with `export *`) for directories. The one-line component forwarder is
  the only `index.ts` pattern for new code (TkDodo, "Please stop using barrel files"; FSD public API rules).

## Promote on the second use

Code starts where it is first needed. Move it up only when a second consumer appears:

- Component used by a second route → `src/components/<kebab-name>/`. Update all imports to `@/components/...`.
  Remove route-specific props and strings first; pass them in.
- Helper used by a second component in the same route → `app/<route>/helpers.ts`. Used by a second route → `lib/<topic>.ts`.
- When the last consumer of shared code goes away, move it back down or delete it.

## Next.js in this client

- The client talks to a separate Fastify API, so there are no Server Actions, no data access layer and no
  database code here. Do not add `"use server"` files; add an endpoint in `server/` and a hook in `lib/hooks/`.
- New pages: keep `page.tsx` free of `"use client"` and render a client view component, as
  `app/agents/page.tsx` does. Put `"use client"` on the view and leaf components that need hooks or events.
- Route groups `(name)` and private folders `_name` are available; do not invent other folder conventions.

## Known deviations (existing code)

These exist today. Follow the rules above for new code; refactor old code only when the task asks for it.

- Inline query key arrays in `lib/hooks/*.ts` instead of key factories.
- `lib/hooks/index.ts` is an `export *` barrel.
- Deep relative imports (`../../../../../../../lib/github-urls`) in some components.
- `FindingCard/constants.ts` re-declares severity colours that `@devdigest/ui` tokens already define.
- Several `page.tsx` files are `"use client"` and hold screen logic directly.

## Review checklist

When reviewing or finishing a change in `client/src`, check:

- [ ] Each new file sits where the placement table says; nothing generic is named `utils`, `common` or `misc`.
- [ ] `page.tsx` is thin; screen logic is in a view under `_components/`.
- [ ] No `fetch`/`api.*` outside `lib/`; new query keys come from a factory.
- [ ] No imports across routes, no upward imports, no runtime import from `@devdigest/shared`.
- [ ] No duplicated constants, helpers or token maps that already exist in `lib/` or `@devdigest/ui`.
- [ ] No hardcoded UI strings or colours.
- [ ] New logic in `helpers.ts`/`lib/` has a colocated test.
