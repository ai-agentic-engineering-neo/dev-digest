---
name: frontend-architecture
description: "Decides where frontend code lives in client/ (Next.js App Router + React) and how it is named: routes, components, domains, services, query hooks, constants, utils, types, form schemas and shared code. Use when adding or moving a page, component, hook, helper, constant, type or API call, when splitting UI from logic, when asking where something should go or what to call it, when planning a refactor, or when reviewing the structure of a client diff. Not for hook rules, performance, RSC details or test writing, which other skills cover, and not for server/."
metadata:
  version: "1.1.0"
---

# Frontend Architecture

UI lives next to its page. Logic lives in domains. Components use logic but don't contain it.

- Code for each rule: [examples.md](examples.md)
- Sources and changelog: [README.md](README.md)

This is a team standard. React and Next.js don't prescribe folders, so don't present these rules as official, and don't "correct" them to a more common style. [Why these choices](#why-these-choices) covers the unusual ones.

## Structure

```text
client/src/
  app/<route>/
    page.tsx                  thin server page: reads params, renders one view
    _components/<Name>/       UI of this route
      <Name>.tsx  <Name>.test.tsx  index.ts
      _components/            UI used only inside <Name>
  components/
    ui/                       design system, no product knowledge
    layout/                   app shell, page frame
  domains/
    <domain>/                 logic of one business area, no JSX
      service.ts              request functions, no React
      queries.ts              query options and reading hooks, live streams included
      mutations.ts            changing hooks
      schemas.ts              Zod form schemas and their types
      types.ts
      constants.ts
      utils.ts  utils.test.ts pure rules, filters, formatting
      hooks/                  UI state hooks, one file per hook
    shared/                   business logic used by several domains, same files
  lib/                        library setup and generic code, no product knowledge
    api-client.ts  query-client.ts  utils.ts  hooks/
  providers/                  theme, toasts, active repo, query client
```

Create only the files a domain needs. A read-only domain has no `mutations.ts`. `src/i18n/`, `src/test/` and `src/vendor/shared/` stay where they are.

Name a domain after a business area, as the server does in `server/src/modules/` (`agents`, `pulls`, `repos`, `reviews`, `settings`), not after a screen. When data touches several areas, use the domain whose server module serves the endpoint.

## Where does this go?

**Logic.** Ask whether the code knows about the product:

| The code | Goes in |
|---|---|
| Knows nothing about the product (API client, query settings, date helpers, `useDebounce`) | `lib/` |
| Is about one domain, even if many pages use it | `domains/<domain>/` |
| Is about the product and used by several domains (cost, severity, GitHub links) | `domains/shared/` |
| Must hold even if the client is bypassed (permissions, invariants) | the backend; the client may repeat it for quick feedback |

**Components.** Start next to the only user and move up only when a second one appears:

| Used by | Goes in |
|---|---|
| One route | that route's `_components/` |
| Several components | `_components/` of their nearest common parent |
| Several routes | `_components/` of their common parent route |
| Unrelated routes, generic UI | `components/ui/` |
| Unrelated routes, knows about the product | `app/_components/`, their common parent |
| Most pages, knows about the product (app shell) | `components/layout/` |

**Everything else:**

| You are writing | Put it in |
|---|---|
| A request | `service.ts` |
| A query key | `queries.ts`, written once |
| A filter, sort, calculation or formatter | `utils.ts` |
| A live stream (`EventSource`) | the connection in `service.ts`, the hook in `queries.ts` |
| A tab, filter or sort order kept in the URL | `hooks/use<Name>.ts` |
| A hook that combines several domains | the folder of the component that uses it |
| A value or list used by the domain | `constants.ts` |
| A display value used by one component | the top of that component's file; used by several, the domain's `constants.ts` |
| Component props | the component's file |
| A type one file uses | that file |
| A type several files use | `types.ts` |
| A type derived from a list or schema | next to that list or schema |
| An API type | import it from `@devdigest/shared`, never retype it. A new one goes in both copies of that package first (see the root `AGENTS.md`) |
| A form rule | `schemas.ts` |
| Form state and submit handling | the form component |
| Text the user sees | `messages/en/<namespace>.json`; constants hold message keys, not text. Text several features use goes in `common.json` |

## Imports

```text
app                →  components, domains, providers, lib
components/layout  →  components/ui, domains, providers, lib
providers          →  components/ui, domains, lib
domains/*          →  domains/shared, lib
components/ui      →  lib
lib                →  nothing else in src
```

- Domains don't import each other, and `domains/shared` imports no other domain. The component that needs several combines them. When a mutation in one domain must refresh another, see [examples.md](examples.md#refreshing-another-domain).
- No component, in `app/` or `components/`, imports `service.ts`. They use hooks from `queries.ts` and `mutations.ts`.
- Two imports have "shared" in their name:
  - `@/domains/shared`: the client's own logic.
  - `@devdigest/shared`: the API contracts. Any file may import types from it, but only types: its runtime values don't resolve in the Next.js build.
- Use relative paths inside one route, component or domain folder, and `@/` for everything else.

## Rules

**Routes**
- `page.tsx` reads `params`, renders one view from `_components/`, and has no `"use client"`. Put the directive on the view.
- The view renders the app shell, breadcrumbs and the "not found" state.
- `app/` holds no constants, utils, services, types or hooks files. Two exceptions, both in the folder of the component that uses them:
  - a form's own hook
  - a hook that combines several domains
- `error.tsx` and `not-found.tsx` hold fallback UI only.
- Use a route group, `(name)/`, only when sections need different layouts.
- Don't add Server Actions or Route Handlers without a reason, such as a secret the browser must not see. The data comes from a separate API.

**Data**
- `service.ts` knows endpoints but not React. `queries.ts` and `mutations.ts` know caching but not endpoints.
- Mutations reuse a key through its options: `getPullsQueryOptions(repoId).queryKey`. A retyped key fails silently when one copy changes.
- If a key has parameters and you need to refresh every variant, export its shared start from `queries.ts` and build the options from it. See [examples.md](examples.md#mutations).
- Domains can't show toasts, because they don't import providers. Return the error or take a callback, and let the component show it.
- Leave `"use client"` out of `queries.ts`, so a server page could also use its query options.

**Utils and constants**
- Utils are pure functions: no hooks, no JSX, no translated text. Pass in the current time or translated strings if needed.
- A function that calls no hook is not a hook: `filterPulls`, not `useFilterPulls`.
- Don't create `helpers.ts` or a file per util. One name for one thing.
- Maps over contract values use `Record<PrStatus, ...>`, so a missing value is a type error.

**Components**
- One folder per component. `index.ts` re-exports that one component; no `export *`, and no index for a whole domain or folder. The UI kit is the exception: import it only from `@devdigest/ui`.
- Style with Tailwind classes. New components get no `styles.ts`.
- Keep headers, filters and toggles on screen while data loads. Return early only in the part that waits for it.
- Named exports, except where Next.js needs a default.
- Nest `_components/` at most three levels deep. Deeper than that, move the component up.

**When to split a component**
- Split when you need "and" to describe it, when it fetches, calculates and renders, or when changing one part keeps breaking another.
- Don't split when the new component would only pass props along. Length alone is a reason to look, not to split.

**When to extract a hook**
- Extract repeated stateful logic, or an Effect that syncs with something outside React.
- Don't extract if you can't give it a clear name, or only to make a component shorter. `usePullsPage` is a sign of that.

**Forms**
- The component imports its schema and keeps state and submit handling. If that grows too long, move it to a hook file in the component's folder.
- Show each error next to its field: check on submit, then update while the user types. Calculate errors during render, don't store them. The server validates again, always.
- No form library is installed:
  - By default, use Zod with `useState`.
  - When you build or rework a whole form with three or more fields, propose React Hook Form with `@hookform/resolvers` and wait for approval. Adding a field or an error to a form doesn't count.

**Growing**
- `service.ts`, `queries.ts`, `mutations.ts`, `schemas.ts`, `types.ts`, `constants.ts` and `utils.ts` start as one file each. `hooks/` is always a folder.
- When a file covers several unrelated topics or gets hard to scan, propose a folder with topic-named files (`utils/format-cost.ts`) and wait for approval. Don't split it unasked.
- Merge similar code only when it changes for the same reason, usually at the third copy.

## Names

| Kind | Rule | Example |
|---|---|---|
| `interface`: the shape of an object | `I` prefix | `IPullFilters`, `IPullsViewProps` |
| `type`: everything else | `Type` suffix | `PullSortType`, `TimelineItemType` |
| `enum` | `Enum` suffix | `PullSortEnum` |
| Constant | `UPPER_SNAKE_CASE`, plural for lists | `PULL_SORTS` |
| Zod schema | camelCase ending in `Schema` | `agentFormSchema` |
| Function | camelCase starting with a verb | `filterPulls`, `getPullsQueryOptions` |
| Component, its file and folder | PascalCase | `PullsView/PullsView.tsx` |
| Boolean | starts with `is`, `has`, `can` or `should` | `isOpen`, `hasError` |
| Event handler | `handle...` inside the component, `on...` for the prop | `handleSubmit`, `onSubmit` |
| Hook and its file | camelCase with `use` | `usePullFilters.ts` |
| Other files and folders | kebab-case | `api-client.ts` |

- Skip the `Type` suffix when the name already ends in `FormValues`, `Kind`, `Variant`, `Name`, `Fn` or `Component`: `AgentFormValues`, `ToastKind`. If you mean "what kind of thing", use `Kind`.
- Endings for what a shape is for: `...Props` (component props), `...Input` (what a create or update takes), `...FormValues` (values in a form).
- For a fixed set of values, prefer a union, or an `as const` list when the app also needs the values at runtime. The suffix `Enum` is only for a real `enum`, which goes in `constants.ts`.
- Never rename types from `@devdigest/shared` or a library. Generic parameters keep their `T`: `TFinding`.

## Steps

**New page or feature**

1. Pick the domain. If none fits, propose a name. Check "Existing code" below for files to extend instead of creating.
2. New endpoint: add its types to both copies of `@devdigest/shared`.
3. `types.ts`, `constants.ts` and `utils.ts`, with a test for the utils.
4. `service.ts`, then `queries.ts` and `mutations.ts`.
5. The view and its components in the route's `_components/`, with tests and text in `messages/en/`.
6. `page.tsx`.
7. Update the route map in `client/README.md` and the keys in `client/docs/data-flow.md`.
8. Run the check below.

**Moving logic out of a component**

1. Cover today's behavior with a test if there is none.
2. Move calculations to `utils.ts`, requests and keys to `service.ts` and `queries.ts`, URL or filter state to `hooks/`. If `src/lib/hooks/` already has the request, keep using it.
3. Leave the JSX, event handlers and hook calls in the component.
4. Keep behavior and styling unchanged in the same diff, including what happens with invalid values.

## Existing code

Most of `client/` predates this structure, and folders such as `domains/` may not exist yet.

- New files follow this skill, also where `client/INSIGHTS.md` or `client/README.md` still describe the old layout.
- A small edit to an existing file stays there, in its style. New logic it needs, such as a form rule, goes in its target file.
- A new request or hook:
  - Reads or changes data under an existing query key: extend the file in `src/lib/hooks/` that owns the key.
  - Needs a new key: create it in `domains/<domain>/`.
- Don't move or rename existing code unless asked. Planned work is in `client/docs/refactoring-backlog.md`.
- Never build a second copy of something that exists. Until it moves, import it from the old location, and extend it there:

| Target | Today |
|---|---|
| `lib/api-client.ts` | `src/lib/api.ts` |
| `domains/<domain>/queries.ts`, `mutations.ts` | `src/lib/hooks/<topic>.ts` |
| `domains/shared/` | `src/lib/format-cost.ts`, `severity.ts`, `github-urls.ts`, `model-label.ts` |
| `_components/` of the `pulls` route | `src/components/run-cost-badge`, `findings-summary`, `repo-not-found`, `diff-viewer` |
| `components/ui/` | `@devdigest/ui` (`src/vendor/ui`) |
| `components/layout/` | `src/components/app-shell`, `src/components/page-shell` |
| `providers/` | `src/lib/providers.tsx`, `theme.tsx`, `toast.tsx`, `repo-context.tsx` |

## Keep it small

A page that shows one list needs a view, `service.ts` and `queries.ts`. Don't add repositories, use-case classes, mappers or a store until a real second case needs them.

## Why these choices

Sources disagree on these points. This is what we picked:

- **UI next to its page, logic in `domains/`.** Pages stay readable, and rules can be tested without rendering. The cost: one change often touches both `app/` and `domains/`.
- **`domains/`, not `features/` or `modules/`.** `features/` normally includes UI, and `modules/` could mean any file.
- **`lib/` and `domains/shared/` are separate**, so the UI kit can use a helper such as `cn()` without importing product logic. A top-level `shared/` would be confused with `@devdigest/shared`.
- **Service, queries and mutations are three files**, so each has one job. The query key still lives in one place.
- **One `utils.ts` per domain**, although some style guides warn against that name: the folder already gives the topic.
- **`I` prefix for interfaces.** Most React projects don't use it. We do, to tell interfaces, types and enums apart when reading, also in GitHub reviews.

## Check

```sh
cd client && pnpm typecheck && pnpm test
```

No lint rule enforces this structure yet, so review by hand:

- [ ] `page.tsx` is thin and has no `"use client"`
- [ ] No new constants, utils, services, types or hooks files in `app/`, except a form's own hook or one that combines several domains
- [ ] No component calls `fetch` or imports `service.ts`
- [ ] No query key typed twice
- [ ] Imports follow the arrows, and no domain imports another
- [ ] No new file in `lib/` knows about the product
- [ ] Names follow the table, and contract types are imported, not copied
- [ ] Nothing moved or renamed that the task didn't ask for

## Other skills

- Hook rules, state, effects, composition, Tailwind: `react-best-practices`. This skill decides where code goes when the two differ.
- Server and client components, route handlers, metadata: `next-best-practices`
- Component and hook tests: `react-testing-library`
- Schema details: `zod`
