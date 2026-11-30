---
name: frontend-ui-architecture
description: "Frontend UI architecture and code organization for React + Next.js App Router: where components, hooks, business logic, constants, types, utils, tests and styles live; how to split components; dependency direction between app/features/shared; Server vs Client Component placement; thin pages; data-access and Server Action layering. Use when creating or moving files, deciding where code belongs, splitting a large component, adding a feature folder, or reviewing structure. Not for component internals (hooks rules, memoization, a11y) — see react-best-practices; not for Next.js file conventions, metadata or optimization — see next-best-practices."
metadata:
  version: "1.2.0"
  last-reviewed: "2026-11-30"
  stack: "React 19, Next.js 15 (App Router), TypeScript, TanStack Query 5, Zod 3"
---

# Frontend UI Architecture

Answers one question: **where does this code live, and what may it depend on?**
Scope is placement, layering and boundaries. Rules about how to write a component, hooks or state live in `react-best-practices`; Next.js file conventions and optimization live in `next-best-practices`. Do not restate them here.

Details: [placement](references/placement.md) · [layering](references/layering.md) · [nextjs-architecture](references/nextjs-architecture.md). Sources and rationale: [README.md](README.md).

## Core principles

1. **Colocate first, promote on the second consumer.** New code starts next to its only user. Move it to a shared location only when a second, unrelated consumer appears.
2. **One-way dependencies:** `shared → features/components → app (routes)`. Lower layers never import higher ones; sibling features never import each other (compose them in the page).
3. **Thin routes.** `page.tsx` / `layout.tsx` compose; they hold no business logic and little markup.
4. **UI → hook → pure function → API client.** Each layer has one job (see Layering).
5. **Server by default.** `'use client'` only on interactive leaves.
6. **Follow the repo's existing shape.** Match what `client/AGENTS.md` and neighbouring folders already do; do not introduce a second convention.

## Where does it go? (decision table)

| Thing | Location | Rule |
|---|---|---|
| Route UI used by one route | `app/<route>/_components/<Name>/` | Private folder, not routable |
| UI used by several routes | `src/components/<name>/` | App-wide; promote on 2nd consumer |
| Generic design-system primitive | `@devdigest/ui` (`src/vendor/ui`) | Import only from the barrel |
| Data hook (TanStack Query) | `src/lib/hooks/<domain>.ts` | One file per domain; components never call `fetch` |
| Hook used by one component | `<Component>/hooks/` or beside it | Colocated |
| Business / domain logic (pure) | `helpers.ts` beside the component, or `src/lib/<name>.ts` if shared | No React, no I/O, unit-testable |
| The only `fetch` | `src/lib/api.ts` | Single client |
| Constants used by one component | `<Component>/constants.ts` | Local by default |
| Constants shared across features | `src/lib/constants.ts` (or domain file) | Only after 2nd consumer |
| Types used by one component | in the component file | Export only when reused |
| API contracts | `@devdigest/shared` (Zod) | Mirror into the client copy (see client/AGENTS.md) |
| Styles | `styles.ts` beside the component | Never a global dump |
| Tests | `Name.test.tsx` beside the source | e2e stays in `e2e/` |
| User-facing strings | `messages/en/<namespace>.json` | Via `useTranslations` |
| Env / config | one validated module; `NEXT_PUBLIC_*` frozen at build | Never read `process.env` ad hoc in components |

## Component folder shape

```
Name/
  Name.tsx            # composition + markup
  index.ts            # public entry: export { Name } from "./Name"
  constants.ts        # optional, local constants
  helpers.ts          # optional, pure logic
  styles.ts           # optional
  hooks/              # optional, component-specific hooks
  Name.test.tsx       # optional
```

Split a component by **one concern**, not by line count: extract when a part is reused, has its own state, or hides a distinct responsibility. Prefer `children`/slot props and compound components over growing props lists.

## Rules

- **MUST** keep dependencies one-way; **MUST NOT** import a sibling feature — lift to `app` or `shared`.
- **MUST** route data access through hooks → `apiFetch`; **MUST NOT** call `fetch` in components or pages.
- **MUST** put domain logic in pure functions outside components; hooks only compose state/effects/queries.
- **MUST** keep query keys as plain arrays ordered generic→specific, one shape per domain (no `queryOptions`/key factories); shape DTOs per screen in `select` via a pure function — see [layering](references/layering.md).
- **MUST** keep server data in TanStack Query, never mirrored into `useState`/global stores (form seeding is the one exception).
- **MUST NOT** use `enum`; use an `as const` object plus a derived union type.
- **MUST NOT** add new `export *` barrels. A per-component `index.ts` is the only barrel in app code; existing barrels (`lib/hooks`) are grandfathered.
- **SHOULD** name by purpose (`useChatRoom`, not `useMount`); one name for pure helpers (`helpers.ts`) — do not split `utils` vs `helpers`.
- **MUST** check dependency direction manually in review — no lint tooling is used for this by decision.

## Process

1. Find the nearest existing analogue (sibling component or feature) and copy its shape.
2. Decide the layer with the table above; default to colocated.
3. Check the dependency direction of every new import.
4. If a rule here conflicts with an existing local pattern, follow the existing pattern and flag the conflict instead of refactoring unasked.

## Version

`1.2.0` — see [README.md](README.md#changelog). Bump the patch for wording fixes, minor for new rules, major when a rule changes meaning.
