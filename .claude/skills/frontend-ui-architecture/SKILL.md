---
name: frontend-ui-architecture
description: "Frontend UI architecture and code organization for the DevDigest client (React 19, Next.js 15 App Router, TanStack Query 5, next-intl): where a new component, hook, constant, util, domain function, type, query or mutation goes; when and how to split a component; where business logic lives; the server/client component boundary; thin pages and route structure; import direction, barrels and index.ts, path aliases, file and export naming. Use this skill whenever you create, move, rename or split files under client/, add a page or route, add a data query or mutation, ask 'where does this go' or 'should this be its own component, hook or file', or review a frontend diff for structure. Use it even when the user doesn't say 'architecture'. For hooks correctness and anti-patterns use react-best-practices, for Next.js API details next-best-practices, for tests react-testing-library."
metadata:
  version: 1.0.0
  updated: 2026-11-25
  tags: react, nextjs, app-router, architecture, folder-structure, colocation, tanstack-query, server-components, frontend
---

# Frontend UI architecture

React and Next.js are deliberately unopinionated about structure. Next.js says to "choose a
strategy that works for you and your team and be consistent". So this skill is a small set of
decisions this repo has made, each backed by sources (see [README.md](README.md)). There are three
ideas behind all of them:

1. **Colocate, promote at the second consumer.** Code lives next to the only thing that uses it, and
   moves to a shared place only when a second consumer appears.
2. **Imports flow one way.** Route → shared components → lib → contracts/design system. Never
   sideways between routes, never upward.
3. **Boundaries are explicit.** Domain rules live in plain functions. Server state lives in the
   query layer. The `'use client'` boundary sits as close to the leaves as practical.

## Where does this go?

| You are adding… | Put it in | Promote when |
|---|---|---|
| A route | `app/<route>/page.tsx` (thin), plus `_components/<Name>View/` | — |
| UI used by one route | `app/<route>/_components/<Name>/<Name>.tsx` | a sibling route needs it → closest common parent's `_components/`, else `src/components/<name>/` |
| A sub-component used by one component | non-exported function in the same file, or `<Parent>/_components/<Sub>/` | another component needs it |
| A primitive with no domain words | `src/vendor/ui` (design system) | — |
| A pure function with no domain nouns | module level in the file, then `<Name>/utils.ts` | ≥2 consumers → the shared `src/lib/` module that needs it |
| A domain rule (sort, count, label, visibility) | colocated `<domain>.ts` | ≥2 routes → `src/lib/<domain>.ts` |
| A constant | the file that uses it, then `<Name>/constants.ts` | ≥2 routes → `src/lib/<domain>.ts` beside its functions |
| A hook used by one component | `<Name>/use-<purpose>.ts` (or in the file) | ≥2 routes → `src/lib/hooks/<domain>.ts` or `src/lib/` |
| A server query | `queryOptions` + key factory in `src/lib/hooks/<domain>.ts` | — |
| A mutation | `use<Verb><Noun>` hook in `src/lib/hooks/<domain>.ts` (owns invalidation + toast) | — |
| An API type | `@devdigest/shared` Zod contract (edit **both** copies), import `z.infer` types | — |
| User-facing text | `messages/en/<ns>.json` + `useTranslations(ns)` | — |
| A provider or context | `src/lib/<name>-context.tsx`, mounted in `src/lib/providers.tsx` or the nearest layout | — |

Details and reasoning: [rules/placement.md](rules/placement.md).

## The rules

1. **No barrels in app code.** Don't create an `index.ts` in a component folder, no `export *`, and
   import the defining file directly. The library entry points `@devdigest/ui` and
   `@devdigest/shared` are the exception. → [rules/imports-and-naming.md](rules/imports-and-naming.md)
2. **`./` inside a module, `@/` across modules.** Never use chains like `../../../../`.
3. **Named exports only.** Use `export default` only where Next.js or `React.lazy` requires it.
4. **Split by responsibility, not by line count.** Split when you can name the piece and it solves
   a real problem (reuse, state scope, testability, readability). Never define a component inside
   another. → [rules/components.md](rules/components.md)
5. **Components render, hooks wire, functions decide.** Domain rules are pure functions with no
   React. Hooks connect them to state, effects and queries. Don't create container/view pairs by
   default. → [rules/logic-and-data.md](rules/logic-and-data.md)
6. **Server state lives only in TanStack Query.** Expose queries as `queryOptions` factories with a
   per-domain key factory. Mutations own their invalidation. Never copy query data into
   `useState`, context or a store. Never call raw `fetch` in a component.
7. **Prefer URL and local state, use context last.** Use a store only for real cross-tree client
   state.
8. **No grab-bag files.** Don't create a global `utils/` or `helpers/`, and don't create new
   `helpers.ts`. A function with a domain noun in its name belongs to a domain module.
   → [rules/constants-utils-types.md](rules/constants-utils-types.md)
9. **Thin pages, leaf-level `'use client'`.** `page.tsx` reads and validates params and renders a
   view. Interactivity lives in client components below it. Next.js server features (Route
   Handlers, Server Actions) don't replace the Fastify API. → [rules/nextjs.md](rules/nextjs.md)
10. **Consistency beats preference.** When the rules leave a choice open, follow the closest existing
    code in client/ that already complies.

## Existing code that predates this skill

client/ was written before these rules. In the following places it still uses older conventions:

| Legacy | Rule now |
|---|---|
| `index.ts` in ~50 component folders (`export { X, X as default }`) | no index; import `./_components/X/X` |
| `helpers.ts` in component folders | `utils.ts` (generic) or `<domain>.ts` (domain) |
| `useXxx()` query hooks in `lib/hooks/*.ts`, and the `lib/hooks/index.ts` `export *` barrel | `xxxQueryOptions()` + key factory; import from the domain file |
| `../../../../../lib/...` relative chains in pages | `@/lib/...` |
| fat `'use client'` pages (e.g. PR detail) | thin page plus `<Name>View` client component |
| duplicated domain constants (severity order in several folders) | one `src/lib/<domain>.ts` |

How to handle it:

- **New code follows the rules**, even next to legacy code.
- **Don't refactor legacy code** in an unrelated change, and don't mass-migrate on your own. A
  migration is its own task, and you can propose it.
- When you **substantially change** a legacy folder (most of its files), migrating that one folder
  is fine: remove its `index.ts` and update the importers. Grep for every importer first.
- When you review a diff, flag new violations. Don't flag pre-existing legacy code.

## Workflow for a frontend change

1. Read `client/INSIGHTS.md` and `client/AGENTS.md`.
2. For each new file, look it up in "Where does this go?". If it's a promotion, move the file and
   fix the imports. Don't copy it.
3. Before you extract a hook or component, check [rules/components.md](rules/components.md) ("Before
   you extract a hook").
4. Check the import direction of every new import. A route importing another route's
   `_components` is a promotion signal.
5. Run `pnpm typecheck` and `pnpm test` in client/.

## Reference files

| File | Read when |
|---|---|
| [rules/placement.md](rules/placement.md) | creating, moving or promoting any file; component folder anatomy |
| [rules/components.md](rules/components.md) | a component grows, you consider splitting, you design props or composition |
| [rules/logic-and-data.md](rules/logic-and-data.md) | adding business logic, a query, a mutation, SSE, context or a store |
| [rules/constants-utils-types.md](rules/constants-utils-types.md) | adding constants, utils, domain functions, types, validation |
| [rules/imports-and-naming.md](rules/imports-and-naming.md) | imports, barrels, aliases, exports, file and symbol names |
| [rules/nextjs.md](rules/nextjs.md) | adding a route, layout, loading/error boundary, server/client split, providers, i18n, BFF questions |
| [README.md](README.md) | sources, the reasoning behind contested choices, changelog |
