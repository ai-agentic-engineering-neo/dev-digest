---
name: frontend-ui-architecture
description: "Code-organization rules for the DevDigest web client (client/, Next.js 15 App Router + React 19 + TanStack Query + next-intl + Tailwind 4). Says where files go and how they import each other: page vs route _components vs src/components vs src/lib, component folder anatomy, constants/helpers/utils/config placement, the api.ts → lib/hooks data layer with query-key factories, where business logic and state live, import boundaries and barrels, Tailwind token styling and i18n placement. Use when creating, moving, splitting or reviewing any file under client/src, adding a page, component, hook, constant or helper, or asking 'where should this go?'. Enforced by `pnpm arch` in client/ (dependency-cruiser + scripts/check.mjs ratchet). Not for React hook/render correctness (react-best-practices), Next.js API details (next-best-practices) or tests (react-testing-library)."
metadata:
  version: "1.1.0"
  updated: "2026-11-29"
  scope: client
  tags: architecture, folder-structure, colocation, nextjs, react, tanstack-query, tailwind, next-intl
---

# Frontend UI Architecture (DevDigest `client/`)

Where code lives in `client/src` and which way imports flow. Each rule has an ID and a severity, so reviews can cite it (for example "FUA-D3, HIGH").

- **CRITICAL**: breaks a module boundary or the data layer. Fix it before merging.
- **HIGH**: will spread drift. Fix it in the same PR.
- **MEDIUM**: hurts consistency. Fix it when you touch the file.

**Out of scope** (use these skills instead): hook and render correctness → `react-best-practices`. RSC and Next.js APIs → `next-best-practices`. Tests → `react-testing-library`. Schemas → `zod`.

## Map of `client/src`

```
app/                      routing only: page.tsx, layout.tsx + route-private code
  <route>/page.tsx        thin entry: params → <RouteView/>
  <route>/_components/<Name>/   code used by this route only (nest _components/ for children)
components/<kebab-name>/  UI shared by 2+ routes (app-shell, diff-viewer, run-cost-badge…)
lib/api.ts                the ONLY place that calls fetch (apiFetch, ApiError, API_BASE)
lib/hooks/<domain>.ts     TanStack Query hooks + <domain>Keys factory, one file per API domain
lib/<topic>.ts            generic utils (format.ts), domain helpers shared app-wide (github-urls.ts),
                          config (feature-models.ts), providers (theme.tsx, toast.tsx, repo-context.tsx)
vendor/ui  (@devdigest/ui)      vendored design system: primitives + Tailwind tokens. Not app code
vendor/shared (@devdigest/shared) vendored Zod contracts: the only source of API types
messages/<locale>/<ns>.json     all UI copy (outside src/)
```

## Where does X go? (decision table)

| You are adding… | Put it in | Rule |
|---|---|---|
| A new screen | `app/<route>/page.tsx` + `app/<route>/_components/<Route>View/` | P1 |
| A component used by one route | `app/<route>/_components/<Name>/` | P2 |
| The same component, now needed by a 2nd route | move to `components/<kebab-name>/` | P3 |
| A constant for one component (threshold, order map, key map) | `<Name>/constants.ts` | C1 |
| A pure domain function (sort findings, count severities) | `<Name>/helpers.ts`, or `lib/<topic>.ts` once shared | C2 |
| A generic formatter or URL builder | `lib/<topic>.ts` (`format.ts`, `github-urls.ts`) | C3 |
| App-wide config (feature list, API base) | `lib/<topic>.ts`, exported as UPPER_SNAKE | C4 |
| A type for an API payload | nowhere new: import it from `@devdigest/shared` | C5 |
| A call to a new API endpoint | `lib/hooks/<domain>.ts` (hook + key in `<domain>Keys`) | D1–D3 |
| UI-only state | the lowest component that needs it | D5 |
| State that should survive reload or be shareable | URL search params (`?tab=`, `?trace=`) | D5 |
| A UI behaviour hook (keyboard, resize) | `<Name>/use-<thing>.ts`, or `lib/use-<thing>.ts` once shared | P6 |
| Text the user sees | `messages/en/<ns>.json` + `useTranslations("<ns>")` | S3 |
| Styling | Tailwind `className` with theme tokens | S1 |

## Rules

### Placement (P)
- **P1 · HIGH.** `page.tsx` stays thin: it reads `params`/`searchParams`, renders `<AppShell>` and one `<RouteView>`. It must not orchestrate queries, invalidate caches, or hold skeleton or error markup. Aim for about 40 lines or fewer. That logic belongs in `_components/<Route>View/`.
- **P2 · MEDIUM.** Code used by a single route lives under that route's `_components/<PascalName>/`. A component's own children go in its nested `_components/`.
- **P3 · HIGH.** Promote code when a second consumer appears. A component moves to `components/<kebab-name>/`, a function to `lib/<topic>.ts`. Never import another route's `_components` (see I3).
- **P4 · MEDIUM.** A component folder holds `<Name>.tsx`, `<Name>.test.tsx` and `index.ts` (named re-export only), plus `constants.ts`, `helpers.ts`, `types.ts` and `use-<thing>.ts` when needed. New code adds no `styles.ts` (S2).
- **P5 · MEDIUM.** Each file exports one public component. Small private sub-parts may stay in the same file. Extract a sub-part into `_components/` once it has its own state or tests.
- **P6 · MEDIUM.** `lib/hooks/` contains **data hooks only**. Behaviour hooks live next to the component that owns them.

### Constants, helpers, utils, config, types (C)
- **C1 · MEDIUM.** Business thresholds, orderings and key maps never appear as literals in JSX. Put them in `<Name>/constants.ts`, in typed UPPER_SNAKE with a one-line JSDoc (as `LOW_CONFIDENCE_THRESHOLD` does).
- **C2 · HIGH.** Domain rules are **pure functions** in `helpers.ts`: no React imports, no hooks, fully unit-testable. Components and hooks call them. They never re-implement the rule inline.
- **C3 · MEDIUM.** Generic utils live in `lib/<topic>.ts`, named by topic. Never create a grab-bag `lib/utils.ts` or `lib/helpers.ts`. Before adding a helper, check `lib/` for one that already exists (`formatUsd`, `githubPrUrl`, …).
- **C4 · MEDIUM.** App-wide config also lives in `lib/<topic>.ts`. Only `lib/api.ts` reads `process.env.NEXT_PUBLIC_*`.
- **C5 · CRITICAL.** API types come from `@devdigest/shared` (or the `lib/types.ts` re-export). Never redefine a contract locally. Extend the shared one in **both** vendored copies (client and server). Props types stay in the component file. A view model shared inside one folder goes in `<Name>/types.ts`.

### Data layer & business logic (D)
- **D1 · CRITICAL.** Only `lib/api.ts` calls `fetch` (SSE `EventSource` helpers also live in `lib/hooks/<domain>.ts`). Components never call `fetch` or `api.*` directly.
- **D2 · HIGH.** Each API domain has one file, `lib/hooks/<domain>.ts`, containing its queries, its mutations and a **query-key factory** `export const <domain>Keys`. Inline `queryKey: [...]` arrays are not allowed.
- **D3 · HIGH.** Cache invalidation and updates live **inside mutation hooks** (`onSuccess`/`onSettled`). Pages and components do not call `useQueryClient()`. When a component needs "refresh after X", expose that as a hook (for example `useInvalidatePrRuns(prId)`).
- **D4 · HIGH.** Layer the code as: `api.ts` (transport + `ApiError`) → `lib/hooks` (cache, polling, SSE) → `helpers.ts` (pure domain rules) → component (render + events).
- **D5 · MEDIUM.** Server data lives only in TanStack Query; never copy it into `useState` or context. UI state stays local in the lowest owner. Navigable or shareable state goes in the URL. React context is only for cross-cutting chrome (theme, toast, active repo). There is no global store.
- **D6 · CRITICAL.** `client/` talks to the Fastify API over HTTP. That is the one data approach, and it is never mixed with others. So there are no Server Actions, no Data Access Layer, no DB or LLM SDKs and no secrets in `client/`. Business rules that must be enforced belong in `server/`.

### Next.js (N)
- **N1 · MEDIUM.** `page.tsx` and `layout.tsx` are Server Components by default. `"use client"` starts at `<RouteView>` or lower. A page reads `await params` and passes values down as props rather than calling `useParams` in the page.
- **N2 · MEDIUM.** Use `_folder` for non-routable code and `(group)` for layouts or sections that must not change the URL.

### Imports & boundaries (I)
- **I1 · MEDIUM.** Anything outside the current component folder is imported through `@/…`, `@devdigest/ui` or `@devdigest/shared`. Relative paths are fine only inside a component folder (`./helpers`, `../constants`). `../../../` is never allowed.
- **I2 · CRITICAL.** Dependencies point one way: `vendor/*` ← `lib/*` ← `components/*` ← `app/*`. `lib` never imports from `components` or `app`, and `components` never imports from `app`.
- **I3 · HIGH.** Never import another route's `_components`. Promote the code first (P3).
- **I4 · MEDIUM.** A component's `index.ts` is its public API and stays allowed. Don't add `export *` aggregators. Import data hooks from `@/lib/hooks/<domain>`, never from the `@/lib/hooks` barrel.
- **I5 · HIGH.** `vendor/` is vendored code: don't add app features there. A new primitive goes into `@devdigest/ui` deliberately, together with its README.

### Styling & copy (S)
- **S1 · MEDIUM.** Style with Tailwind `className` and the theme tokens from `vendor/ui/styles.css`: `bg-bg-surface`, `text-text-secondary`, `border-border`, `text-crit`, `bg-warn-bg`, `font-mono`, and so on. Never use raw hex or `rgb()`.
- **S2 · MEDIUM.** Don't add new `styles.ts` files or `style={{…}}` objects. `style` is allowed only for runtime values such as computed widths or offsets. Existing `styles.ts` is legacy: migrate the component you are already changing to Tailwind, in the same PR.
- **S3 · HIGH.** All user-visible text, including error and empty states, goes through `next-intl`. Use one namespace per feature (`messages/en/<ns>.json`) and put shared strings in `common`. Tests must provide every namespace the tree reads.

## Start from a template, copy a reference

- **Templates** ([templates/](templates/README.md)) already satisfy the rules: a component folder, a thin `page.tsx` + `<Route>View`, a domain hooks file with `<domain>Keys`, and a messages namespace. Copy one, then rename the placeholders.
- **Reference implementations** in the repo:

| Pattern | Golden file(s) |
|---|---|
| Component folder (constants + pure helpers + tests) | `src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/` |
| Thin page → View | `src/app/agents/page.tsx` → `_components/AgentsListView/` |
| Promoted shared component | `src/components/run-cost-badge/` |
| Generic util + unit test | `src/lib/format.ts` + `format.test.ts` |
| Transport + error normalization | `src/lib/api.ts` |
| Domain hooks with key factory | `templates/data-hooks/__domain__.ts`, until improvement-plan step 2.1 migrates `src/lib/hooks/*` |

Don't copy from the legacy hotspots in the README migration tracker (fat pages, `styles.ts`, inline keys).

## Enforcement

Run `pnpm arch` inside `client/`. It is also a CI step in `client.yml`. It runs two checks, and both use a **ratchet**: legacy violations are baselined, any new one fails.

- `pnpm arch:imports`: dependency-cruiser (`client/.dependency-cruiser.cjs`) checks FUA-I2, I3, I4 and circular imports. It needs Node 20/22/24, not 23.
- `pnpm arch:check`: `scripts/check.mjs` checks the text rules D1–D3, P1, I1, S1–S3 and C3. Output is `FUA-xx · SEVERITY · path:line · problem → fix`. Use `--json` for tools; PR Self Review blocks on CRITICAL.
- **Exception:** add `// fua-allow: <RULE-ID> <reason>` on or above the line (text rules only). Import rules go into the baseline, with the reason in the PR.
- **Fixed legacy code:** lock it in with `pnpm arch:check:baseline` / `pnpm arch:imports:baseline` in the same PR.

Details: [references/enforcement.md](references/enforcement.md).

## Workflow

1. **Before adding a file:** find its row in the decision table, check whether something similar already exists (`lib/`, `components/`), and start from a template.
2. **Feature that touches server + client:** follow [references/full-stack-feature.md](references/full-stack-feature.md).
3. **Before moving code:** apply P3/I3. Moving it means updating imports to `@/…` and keeping its `index.ts`.
4. **Before finishing:** run `pnpm typecheck && pnpm test && pnpm arch` inside `client/`, then go through the checklist below.

## Review checklist

- [ ] `page.tsx` is thin (no queries, no invalidation, no skeleton or error markup) (P1)
- [ ] New code sits at the right level: route `_components`, shared `components`, or `lib` (P2/P3)
- [ ] No cross-route `_components` imports and no `../../../` (I1/I3)
- [ ] Imports only point toward `vendor` (I2)
- [ ] No `fetch`/`api.*` outside `lib/` and no inline `queryKey` arrays (D1/D2)
- [ ] No `useQueryClient` in components or pages (D3)
- [ ] Domain rules are pure functions in `helpers.ts`, constants are in `constants.ts` (C1/C2)
- [ ] No locally redefined API types (C5)
- [ ] Tailwind token classes are used, no new `styles.ts` or inline style objects (S1/S2)
- [ ] All copy comes from `messages/` (S3)
- [ ] `pnpm arch` is green. Every new `fua-allow` or baseline entry has a reason

## References

- [references/placement.md](references/placement.md): folder anatomy, the promotion rule and thin-page examples taken from this repo
- [references/data-layer.md](references/data-layer.md): key factories, mutation-owned invalidation and the layering example
- [references/boundaries.md](references/boundaries.md): import direction, barrels and an optional ESLint enforcement config
- [references/styling-i18n.md](references/styling-i18n.md): the Tailwind token map, `styles.ts` → Tailwind migration and i18n namespaces
- [references/enforcement.md](references/enforcement.md): the checks, ratchet baselines, output format and exceptions
- [references/full-stack-feature.md](references/full-stack-feature.md): the ordered checklist for features that touch the server and the client (with `onion-architecture`)
- [templates/](templates/README.md): copy-paste starting points
- [README.md](README.md): motivation, decisions, all sources, changelog
