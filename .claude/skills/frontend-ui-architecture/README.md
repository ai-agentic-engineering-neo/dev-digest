# frontend-ui-architecture

**Version:** 1.0.0 · **Updated:** 2026-12-02

A Claude Code skill that answers *"where does this code go and how should it be split?"*
for React and Next.js (App Router) frontends: components, hooks, constants,
helpers/utils/lib, types, business logic, the data/API layer, imports and boundaries,
naming, and the server/client split.

It covers **architecture and code organization only**. Performance, styling and testing
technique live in other skills (`react-best-practices`, `next-best-practices`,
`react-testing-library`), and this skill links to them instead of repeating them.

## Layout

```
frontend-ui-architecture/
├── SKILL.md                         # the rules (loaded when the skill triggers)
├── README.md                        # this file: what, why, versions, all sources
├── references/
│   ├── nextjs-app-router.md         # Next.js App Router architecture in depth
│   ├── layering-examples.md         # before/after refactors for the layering rules
│   ├── enforcement.md               # ESLint configs for boundaries, cycles, naming
│   └── devdigest.md                 # mapping to DevDigest client/ + known gaps
└── evals/                           # test prompts (claude plugin eval format)
```

`SKILL.md` stays short. The reference files are read only when a task needs them
(progressive disclosure).

## Decisions taken in v1.0.0

Where sources disagree (see "Disputed" below), the skill takes these stances:

| Topic | Stance | Why |
|---|---|---|
| Scope | Generic React/Next.js rules in `SKILL.md`; DevDigest specifics in `references/devdigest.md` | Reusable in other projects; project facts kept separate so they can be updated |
| Component folders | PascalCase folder per component: `Name.tsx`, `Name.test.tsx`, `constants.ts`, `helpers.ts`, `styles.ts`, `index.ts`, private `_components/` | Matches DevDigest `client/` and Josh Comeau (#22); colocation (#20) |
| Barrel files | Single-entry `index.ts` per component folder allowed; aggregate `export *` barrels not allowed in app code | Keeps a folder-level public surface (#22–#24) without the cost and cycles of aggregate barrels (#13, #43–#45) |
| Feature code in Next.js | Colocate in `app/<route>/_components`, then promote to `src/features/<domain>/` or shared once a second route needs it | Next.js docs (#1) + promotion rule (#20, #23); FSD (#70) documented as an option |
| Layering depth | Hooks + data layer + pure domain functions by default; use-case layer only for real multi-step branching | #29, #33 ("only worth it if you in fact have logic") |
| File casing | PascalCase for components; kebab-case for other modules; fixed lowercase role files | Matches the existing code; "pick one and lint it" (#43, #49) |

## Changelog

- **1.0.0** (2026-12-02): first version, based on the research below (72 sources).

## How the research was done

Web search across official docs and recognized practitioners, followed by reading the key
pages in full. Every source below has a status:

- ✅ read in full: takeaways come from the page itself
- 🟡 partly read: the first part was read word for word; the rest came from a summary
- 🔍 search only: found and described in search results, not opened yet; verify before quoting

All URLs were link-checked on 2026-12-02 (HTTP 200, or confirmed through the GitHub API).
Three could not be checked automatically: the two marked "not verified" and Medium (#35),
which blocks automated requests.

---

# Sources

## 1. Official docs (highest authority)

| # | Source | Status | Key takeaways |
|---|---|---|---|
| 1 | [Next.js: Project structure and organization](https://nextjs.org/docs/app/getting-started/project-structure) | ✅ | Next.js calls itself "unopinionated" about structure. Files under `app/` stay private unless they are `page`/`route` files. A `_folder` opts out of routing (`app/blog/_components`, `_lib`). A `(group)` folder groups code without changing the URL. Three valid strategies: everything outside `app/`, shared folders inside `app/`, or split by feature/route. "Choose a strategy … and be consistent." |
| 2 | [Next.js: How to think about data security](https://nextjs.org/docs/app/guides/data-security) | ✅ | Pick **one** data-access model and don't mix them: HTTP APIs (existing or large orgs), a **Data Access Layer** (new projects), or component-level access (prototypes only). The DAL runs only on the server, checks authorization and returns minimal **DTOs**. It lives in e.g. `data/*.ts` with `import 'server-only'`, and only the DAL reads `process.env`. Server Actions stay thin and delegate to the DAL, and each action re-checks auth: "a page-level authentication check does not extend to the Server Actions". Full Next.js set in §9. |
| 3 | [Next.js: Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) | 🔍 | Server Components fetch data; Client Components handle interactivity. Pass Server Components as `children` into Client Components. Wrap third-party client-only components in your own `'use client'` file. |
| 4 | [react.dev: Thinking in React](https://react.dev/learn/thinking-in-react) | 🔍 | Split the UI into a component hierarchy by single responsibility. Find the minimal state. Decide where each piece of state lives. |
| 5 | [react.dev: Keeping Components Pure](https://react.dev/learn/keeping-components-pure) | 🔍 | Render must be pure. Side effects belong in event handlers, or in Effects as a last resort. |
| 6 | [react.dev: Choosing the State Structure](https://react.dev/learn/choosing-the-state-structure) | 🔍 | Avoid redundant or duplicated state. Compute derived values during render. Prefer flat state. |
| 7 | [react.dev: You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect) | 🔍 | Effects are an escape hatch for syncing with external systems. Don't derive data or handle user events in Effects. |
| 8 | [react.dev: Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks) | 🔍 | Custom hooks share stateful *logic*, not state. Names start with `use`. Use them to hide external-system details from components. |
| 9 | [react.dev: Scaling Up with Reducer and Context](https://react.dev/learn/scaling-up-with-reducer-and-context) | 🔍 | Move complex update logic into a reducer. Provide it through context, wrapped in custom hooks. |
| 10 | [Redux Style Guide](https://redux.js.org/style-guide) + [Redux FAQ: Code Structure](https://redux.js.org/faq/codestructure) | 🔍 | Recommends **feature folders** with single-file logic ("ducks" / `createSlice`) over folder-by-type (`actions/`, `reducers/`). |
| 11 | [Angular Style Guide](https://angular.dev/style-guide) | 🔍 | Not React, but the classic statement of: one concept per file, tests next to the code under test, folders-by-feature. The older guide adds LIFT (Locate, Identify, Flat, Try DRY). |
| 12 | [Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html) | 🔍 | `CONSTANT_CASE` for module-level constants that must not change. Naming and identifier rules. |

## 2. Reference architectures (opinionated, complete systems)

| # | Source | Status | Key takeaways |
|---|---|---|---|
| 13 | [bulletproof-react: Project Structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md) | ✅ | Folders under `src/`: `app/` (routes, provider, router) · `components/` · `config/` · `features/` · `hooks/` · `lib/` · `stores/` · `testing/` · `types/` · `utils/`. "Organize most of the code within the features folder". Each feature has `api/ components/ hooks/ stores/ types/ utils/`, and only the folders it needs. **Imports flow one way: shared → features → app.** No feature-to-feature imports: "compose different features at the application level". Enforced with `import/no-restricted-paths`. **No barrel files**: import files directly. |
| 14 | [bulletproof-react: Project Standards](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-standards.md) | ✅ | Absolute imports `@/* → src/*`. Kebab-case files and folders, enforced with `eslint-plugin-check-file`. ESLint + Prettier + TS + Husky. |
| 15 | [bulletproof-react: API Layer](https://github.com/alan2207/bulletproof-react/blob/master/docs/api-layer.md) | ✅ | One preconfigured API client (`src/lib/api-client.ts`). Each request is declared once in `features/<f>/api/<verb-noun>.ts` with: types + validation schema, a fetcher function, and a query/mutation hook. Don't declare requests "on the fly". |
| 16 | [Feature-Sliced Design: Overview](https://feature-sliced.design/docs/get-started/overview) | ✅ | Three levels: **layers** (scope), **slices** (business domain), **segments** (technical purpose: `ui`, `api`, `model`, `lib`, `config`). "A module on one layer cannot use other modules on the same layer, or the layers above." Adopt step by step, starting with App and Shared. |
| 17 | [Feature-Sliced Design: Layers](https://feature-sliced.design/docs/reference/layers) | ✅ | Layers: app → (processes, deprecated) → pages → widgets → features → entities → shared. Shared `lib` must not be a dump of "utils/helpers": each lib has one documented focus. **"components, hooks, and types are bad segment names"**: name segments by purpose, not by kind of code. "Not everything needs to be a feature." Cross-entity references use `@x`. |
| 18 | [Feature-Sliced Design: Public API](https://feature-sliced.design/docs/reference/public-api) | 🔍 | Each slice exposes a public API (index) and nothing is imported from its internals. Read this together with the barrel-file debate (§6). |
| 19 | [Steiger: FSD linter](https://github.com/feature-sliced/steiger) | 🔍 | Lints FSD rules (layer imports, public API, segment names). |

## 3. Folder structure & colocation (practitioners)

| # | Source | Status | Key takeaways |
|---|---|---|---|
| 20 | [Kent C. Dodds: Colocation](https://kentcdodds.com/blog/colocation) | 🟡 | **"Place code as close to where it's relevant as possible."** Things that change together live together. Tests and docs sit next to the code; no mirrored `test/` tree. Don't move a helper to global `utils/` just because it *might* be reusable. Don't use one-component-per-file lint rules. |
| 21 | [Kent C. Dodds: State Colocation will make your React app faster](https://kentcdodds.com/blog/state-colocation-will-make-your-react-app-faster) | 🔍 | Keep state as close to where it's used as possible, to limit re-renders. |
| 22 | [Josh W. Comeau: Delightful React File/Directory Structure](https://www.joshwcomeau.com/react/file-structure/) | ✅ | Organizes **by function, not feature**: `components/ hooks/ helpers/ utils.ts constants.ts`. Each component gets a folder (`FileViewer/FileViewer.tsx`, `.helpers.ts`, `.types.ts`, sub-components, `index.ts`). **helpers = project-specific; utils = generic, copied between projects.** A helper starts inside the component and moves to `src/helpers` once a second place needs it. One app-wide `constants.ts`. PascalCase components, kebab-case hooks and helpers. Uses `index.ts` re-exports, but notes they break under the App Router. |
| 23 | [Robin Wieruch: React Folder Structure Best Practices (2026)](https://www.robinwieruch.de/react-folder-structure/) | ✅ | Grows in steps: single file → component folders (`index` + `component` + `test` + `style`) → technical folders (`components/ hooks/ context/ utils/`) → `features/`. Only *reusable* hooks go to `src/hooks/`. **Promote to shared once ≥2 features use it**; features don't import each other. Avoid nesting more than 2 levels. Vocabulary table: `lib/` = wrappers, `utils/` = generic, `helpers/` = project-specific, plus `api/ stores/ config/ types/ providers/ layouts/`. Kebab-case. |
| 24 | [Nadia Makarevich (Developer Way): React project structure for scale](https://www.developerway.com/posts/react-project-structure) | ✅ | Split the app into feature "black boxes", each with a public API (`index.ts`). Inside a feature: `data/ shared/ ui/` layers. **Strict hierarchy: import only from children, never from neighbours**; shared code moves to the shared layer. Feature-local `utils.ts` and `hooks.tsx` hold code used only in that feature. Max 3–4 folder levels. Start flat; add packages later. Example repo: [developerway/example-react-project](https://github.com/developerway/example-react-project). |
| 25 | [Nadia Makarevich: React components composition — how to get it right](https://www.developerway.com/posts/components-composition-how-to-get-it-right) | 🔍 | Start implementing from the top. Extract a component only when there is a real need. |
| 26 | [Johannes Kettmann (profy.dev): Screaming Architecture — evolution of a React folder structure](https://dev.to/profydev/screaming-architecture-evolution-of-a-react-folder-structure-4g25) (dev.to cross-post; the profy.dev original URL is not verified) | 🔍 | Starts grouped by type, ends feature-driven. The folder tree should "scream" what the app does, not which framework it uses (Uncle Bob's term). |
| 27 | [Alex Kondov: Tao of React](https://alexkondov.com/tao-of-react/) | 🔍 | Free book of 80+ principles (architecture, components, testing, performance), updated in 2024. Also see [Locality of behavior in React components](https://alexkondov.com/articles). |
| 28 | [mithi/react-philosophies](https://github.com/mithi/react-philosophies) | 🔍 | Guidelines, not rules. Draws on Sandi Metz, Kent C. Dodds and the Zen of Python. Good for "how small should a component be" and "when to abstract". |

## 4. Business logic, domain & API layers

| # | Source | Status | Key takeaways |
|---|---|---|---|
| 29 | [Juntao Qiu (martinfowler.com): Modularizing React Applications with Established UI Patterns](https://martinfowler.com/articles/modularizing-react-apps.html) | 🟡 | "There isn't such a thing as React application." Use layers: **view / domain (model) / data**. Separate view from non-view logic. Non-view code has no React imports. Fetching and reshaping data in `useEffect` is the anti-pattern. Map API data with a function (`convertPaymentMethods`). Business rules go in domain objects (`PaymentMethod.label`, `isDefaultMethod`). Keep the UI thin. Example layout: `components/ hooks/ models/ types.ts`. |
| 30 | [Juntao Qiu (martinfowler.com): Headless Component](https://martinfowler.com/articles/headless-component.html) | 🔍 | A hook owns behaviour and state (open/close, keyboard navigation) without any UI. The view is swappable. Example libraries: Downshift, React Table. |
| 31 | [Juntao Qiu (martinfowler.com): Data Fetching Patterns in Single-Page Applications](https://martinfowler.com/articles/data-fetch-spa.html) | 🔍 | Patterns: async state handler, parallel fetching, fallback markup (Suspense), code splitting, prefetching. |
| 32 | [Martin Fowler: Presentation Domain Data Layering](https://martinfowler.com/bliki/PresentationDomainDataLayering.html) | 🔍 | The classic three-layer split that #29 applies to React. |
| 33 | [Johannes Kettmann: Path To A Clean(er) React Architecture (series)](https://dev.to/jkettmann/series/27067) — esp. [Part 6: Business Logic Separation](https://dev.to/jkettmann/path-to-a-cleaner-react-architecture-part-6-business-logic-separation-221g) | ✅ (Part 6), 🔍 (rest) | Series steps: shared API client → fetch functions → data transformations in the API layer → domain entities vs DTOs → infrastructure services → **use cases in `src/application/`** (plain functions, dependencies injected, return `{ error }`, unit-tested with mocks) → domain logic in `src/domain/` → React Query. A hook only wires real services into the use case. "Only worth it if you in fact have logic." A plain API request doesn't need a use case. |
| 34 | [Khalil Stemmler: Client-Side Architecture Basics](https://khalilstemmler.com/articles/client-side-architecture/introduction/) | 🔍 | Layers of a client app: view, presentation/UI logic, interaction (application) logic, state, networking. Applies command-query separation (CQS) and separation of concerns. Warns against copying clean architecture dogmatically. Follow-up: [Does DDD belong on the frontend?](https://khalilstemmler.com/articles/typescript-domain-driven-design/ddd-frontend) |
| 35 | [Dan Abramov: Presentational and Container Components](https://medium.com/@dan_abramov/smart-and-dumb-components-7ca2f9a7c7d0) | 🔍 | The historical pattern. The 2019 author's note says **hooks now do this job**: don't split components dogmatically. Use it as the "why" behind "logic in hooks, view in components". |
| 36 | [patterns.dev: React patterns](https://www.patterns.dev/react) (URL not verified: host unreachable from the dev machine) | 🔍 | Catalog of container/presentational, hooks, compound components, render props and HOC patterns, updated for React 19 and the App Router. "Design patterns are descriptive, not prescriptive." |

## 5. Server state, client state & data hooks

| # | Source | Status | Key takeaways |
|---|---|---|---|
| 37 | [Kent C. Dodds: Application State Management with React](https://kentcdodds.com/blog/application-state-management-with-react) | ✅ | "React is a state management library." Keep state local; lift it up; use composition before context. "Don't reach for context too soon!" Provider + `useX()` hook that throws when there is no provider. Colocate providers per page or feature. **Two buckets: server cache vs UI state**, and "we make a mistake when we combine the two". Use react-query for the cache. |
| 38 | [TkDodo: Practical React Query](https://tkdodo.eu/blog/practical-react-query) | ✅ | "The server owns the data." Don't copy query data into local state. Don't use `setQueryData` as a local store. Every variable the `queryFn` uses goes into the `queryKey`. **Wrap every `useQuery` in a custom hook**, which keeps fetching out of the UI and holds the key and transforms in one place. Example location: `feature/todos/queries.ts`. |
| 39 | [TkDodo: Effective React Query Keys](https://tkdodo.eu/blog/effective-react-query-keys) | 🔍 | One query-key factory per feature. Keep the queries file colocated with the feature and export only the hooks; keys and fetchers stay private. Always use array keys. |
| 40 | [TkDodo: The Query Options API](https://tkdodo.eu/blog/the-query-options-api) | 🔍 | `queryOptions()` as the typed unit for sharing key + fn, replacing key factories. |
| 41 | [TanStack Query: TkDodo's blog index](https://tanstack.com/query/latest/docs/framework/react/community/tkdodos-blog) | 🔍 | Official index of the series above. |
| 42 | [Kent C. Dodds × Tanner Linsley: separating UI state and server state (podcast)](https://kentcdodds.com/chats/03/12/tanner-linsley-separates-ui-state-and-server-state) | 🔍 | Background on the server vs UI state split. |

## 6. Imports, barrels, boundaries & enforcement

| # | Source | Status | Key takeaways |
|---|---|---|---|
| 43 | [TkDodo: Please Stop Using Barrel Files](https://tkdodo.eu/blog/please-stop-using-barrel-files) | ✅ | Barrels cause circular imports and slow dev starts: removing them took one Next.js app from ~11k loaded modules to ~3.5k (−68%). `optimizePackageImports` only works on pure barrels. Barrels are fine **only for libraries**, which need a single entry point. Lint with `import/no-cycle` and one filename casing (`unicorn/filename-case`). |
| 44 | [Atlassian: Faster builds when removing barrel files](https://www.atlassian.com/blog/atlassian-engineering/faster-builds-when-removing-barrel-files) | 🔍 | Industry case study: ~75% faster builds after removing barrels. |
| 45 | [Marvin Hagemeister: Speeding up the JS ecosystem — The barrel file debacle](https://marvinh.dev/blog/speeding-up-javascript-ecosystem-part-7/) | 🔍 | Why barrels make tools load thousands of unneeded modules. |
| 46 | [Vercel: How we optimized package imports in Next.js](https://vercel.com/blog/how-we-optimized-package-imports-in-next-js) | 🔍 | `optimizePackageImports`; some libraries have up to 10k re-exports. |
| 47 | [eslint-plugin-boundaries](https://github.com/javierbrea/eslint-plugin-boundaries) ([element-types rule](https://github.com/javierbrea/eslint-plugin-boundaries/blob/HEAD/docs/rules/element-types.md)) | 🔍 | Declare element types (app / feature / shared …) and the allowed dependencies between them, in ESLint flat config (v5+). |
| 48 | [eslint-plugin-import: no-restricted-paths](https://github.com/import-js/eslint-plugin-import/blob/main/docs/rules/no-restricted-paths.md) · [no-cycle](https://github.com/import-js/eslint-plugin-import/blob/main/docs/rules/no-cycle.md) | 🔍 | The lighter option bulletproof-react uses: import zones plus cycle detection. |
| 49 | [eslint-plugin-check-file](https://github.com/dukeluo/eslint-plugin-check-file) · [unicorn/filename-case](https://github.com/sindresorhus/eslint-plugin-unicorn/blob/main/docs/rules/filename-case.md) | 🔍 | Enforce file and folder naming conventions. |

## 7. Utils / helpers / constants & abstraction

| # | Source | Status | Key takeaways |
|---|---|---|---|
| 50 | [Kent C. Dodds: AHA Programming](https://kentcdodds.com/blog/aha-programming) | 🔍 | Avoid Hasty Abstractions. Duplication is cheaper than the wrong abstraction (Sandi Metz). Abstract once the commonalities are clear. |
| 51 | [Sandi Metz: The Wrong Abstraction](https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction) | 🔍 | The original "prefer duplication over the wrong abstraction". |
| 52 | [Epic Web: AHA principle](https://www.epicweb.dev/principles/craft/architecting-projects/aha) | 🔍 | Same principle, from Kent's principles collection. |
| 53 | [Xebia: No more helpers, please](https://xebia.com/blog/no-more-helpers-please/) | 🔍 | If you can't name a module without "util", "helper" or "common", the boundary is wrong. |
| 54 | [Douglas Parsons: Don't write utils — name carefully](https://dev.to/dglsparsons/don-t-write-utils-how-to-become-an-amazing-programmer-by-naming-carefully-m1m) | 🔍 | Name modules by purpose, like a standard library (`date-format.ts`, not `utils.ts`). |
| 55 | [Kent C. Dodds: Inversion of Control](https://kentcdodds.com/blog/inversion-of-control) · [Compound Components](https://kentcdodds.com/blog/compound-components-with-react-hooks) | 🔍 | Avoid "prop explosion" in shared components: hand control to callers instead (compound components, render props, state reducer). |

## 8. Agent-skill prior art (structure/format reference only)

| # | Source | Status | Notes |
|---|---|---|---|
| 56 | [vercel-labs/agent-skills — react-best-practices](https://github.com/vercel-labs/agent-skills/tree/main/skills/react-best-practices) | 🔍 | 40–70 rules in 8 categories, mostly about *performance*. One file per rule, compiled into `AGENTS.md`. Useful as a format model, not a structure source. |

## 9. Next.js App Router architecture (not performance)

Scope: where code lives in a Next.js App Router app, how the server/client split shapes
the folder layout, and where data reads, mutations and auth go. Performance topics
(caching knobs, bundling, images, fonts) are out of scope; they belong to `next-best-practices`.

| # | Source | Status | Key takeaways |
|---|---|---|---|
| 57 | [Next.js: Server and Client boundary](https://nextjs.org/docs/app/guides/server-and-client-boundary) | ✅ | Each module belongs to the server graph, the client graph, or both. Code crosses the boundary through **imports**; data crosses through **serializable props**. "You only need `'use client'` at the entry to a client subtree, not on every file inside it." Prefer a thin client wrapper over marking shared components. Server Components passed as `children` stay out of the client graph. Compound `Menu.Item`-style statics break across the boundary, so use named exports. Use a Client Component only for state that changes in the browser. |
| 58 | [Next.js: Backend for Frontend](https://nextjs.org/docs/app/guides/backend-for-frontend) | ✅ | Route Handlers are *public HTTP endpoints*. Next.js is "an API layer", not a full backend. **Server Components call the data source directly, not your own Route Handlers.** Server Actions are for mutations; using them to fetch runs requests one after another. For a separate backend, use `rewrites` for plain pass-through, or a `app/api/[...slug]/route.ts` proxy with an allow-list when you must validate, authenticate or transform. Don't forward every incoming header, which leaks Cookie and Authorization. `proxy.ts`/middleware is not an auth layer. |
| 59 | [Next.js: Single-page applications](https://nextjs.org/docs/app/guides/single-page-applications) | ✅ | Next.js can run as a client-heavy SPA and adopt server features step by step. Start the fetch in a layout, pass the **Promise** to a context provider and unwrap it with `use()` under `<Suspense>`. Place providers on the **narrowest subtree**, not the root layout. A pure reducer can be shared by the Server Action and the client so optimistic and real results match. Example files: `app/user-provider.tsx`, `app/actions.ts`, `app/todos-reducer.ts`. |
| 60 | [Next.js: TanStack Query guide](https://nextjs.org/docs/app/guides/client-side-data-fetching/tanstack-query) | ✅ | `QueryClientProvider` sits in a `'use client'` `providers.tsx`, rendered from the nearest shared layout. **A shared `<feature>-cache.ts` exports the query `key` and `options`.** Server and client both import it, so it must import neither server-only nor client-only code. A Server Component prefetches and renders `<HydrationBoundary>`; after hydration, TanStack owns the browser copy. Suggested files per feature: `providers.tsx`, `<feature>-cache.ts`, `data.ts` (server reads), `actions.ts`, `<feature>-view.tsx`. |
| 61 | [Sebastian Markbåge (Next.js blog): How to Think About Security in Next.js](https://nextjs.org/blog/security-nextjs-server-components-actions) | ✅ | The original source for the three data models: **stick to one approach**. In a DAL, "every API should accept the current user and check" access, and returns DTOs. Client Components get minimal props: passing a whole `User` object is a bad interface. Render never mutates. Server Action arguments "must always be treated as hostile". Route Handlers and middleware are "escape hatches". Keep the security-sensitive layer small and easy to audit. |
| 62 | [TanStack Query: Advanced Server Rendering](https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr) | ✅ | `app/providers.tsx` (`'use client'`, `getQueryClient()`: a new client per request on the server, one shared client in the browser). Treat Server Components "as a place to prefetch data, nothing more". **Don't use Server Actions as `queryFn`**; they're fine for `useMutation`. For a new RSC app, "avoid bringing in React Query until you actually need it". |
| 63 | [Dan Abramov: What Does "use client" Do?](https://overreacted.io/what-does-use-client-do/) | ✅ | "`'use client'` is a typed `<script>`", "`'use server'` is a typed `fetch()`". The directives are about the **module system**: they "open the door" between two environments, and they are not labels for files. Think of the app as one program split between two machines. Imports make the boundary typed and visible to "Find All References". |
| 64 | [Dan Abramov: The Two Reacts](https://overreacted.io/the-two-reacts/) | 🔍 | `UI = f(data)(state)`: some code belongs on the server (data), some on the client (state). Background for #63. |
| 65 | [react.dev: `'use client'` reference](https://react.dev/reference/rsc/use-client) | 🔍 | The boundary sits in the **module dependency tree**, not the render tree: everything a `'use client'` module imports becomes client code. Move `'use client'` lower in the tree. |
| 66 | [Next.js: `'use client'` directive](https://nextjs.org/docs/app/api-reference/directives/use-client) | 🔍 | Next.js API reference for the same rules as #65. |
| 67 | [Next.js: Fetching data](https://nextjs.org/docs/app/getting-started/fetching-data) · [Mutating data](https://nextjs.org/docs/app/getting-started/mutating-data) | 🔍 | Official getting-started pages: reads in Server Components (or client libraries), mutations through Server Functions/Actions. |
| 68 | [Josh W. Comeau: Making Sense of React Server Components](https://www.joshwcomeau.com/react/server-components/) | 🔍 | Mental model: RSC is not "SSR 2.0". Server Components run only on the server, and Client Components still render on the server too. |
| 69 | [Robin Wieruch: Feature-based React Architecture](https://www.robinwieruch.de/react-feature-architecture/) | ✅ | Feature folders carry server reads: `src/features/<f>/queries/get-<x>.ts`, called directly by Server Components. Queries are "single purpose, lightweight, and descriptive" (no `getPostWithComments`). **The page composes features**: it runs `Promise.all` over feature queries and passes the results down. Passing one component as a prop to another keeps the server/client choice independent per feature. |
| 70 | [Feature-Sliced Design: Usage with Next.js](https://feature-sliced.design/docs/guides/tech/with-nextjs) | ✅ | Next.js routing stays in root `app/`; FSD lives in `src/` with `_app`/`_pages` renamed to avoid clashes. `app/**/page.tsx` only re-exports from `@/_pages/<x>`. A slice that mixes server and client code gets an **`index.server.ts`** public API. Route Handlers live in `_app/api-routes` and are re-exported from `app/api/.../route.ts`. DB queries go in `shared/db`. |
| 71 | [OWASP: Next.js Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Nextjs_Security_Cheat_Sheet.html) | 🔍 | Architecture angle: proxy/middleware only for optimistic redirects. Page-level auth does not cover Server Actions; authorize in the DAL or API layer. |
| 72 | [Next.js blog: Building APIs with Next.js](https://nextjs.org/blog/building-apis-with-nextjs) | 🔍 | When Route Handlers make sense vs. a separate backend; the BFF pattern. |

**Next.js-specific consensus**
1. **`app/` is the routing layer; pages stay thin and compose features.** Domain code lives in feature folders (`src/features`, FSD slices) or private `_folders`. (#1, #69, #70, and DevDigest's own `client/CLAUDE.md`)
2. **Choose one data-access model and say which one in the docs.** (#2, #61) With a separate backend (DevDigest), it's the *HTTP APIs* model.
3. **Server-only code sits behind `import 'server-only'`**, returns DTOs, and is the only place that reads secrets or env. (#2, #61)
4. **`'use client'` marks the entry of a client subtree, as low as possible.** Pass server content as `children`. (#57, #63, #65)
5. **Reads in Server Components or a query cache. Mutations through Server Actions or `useMutation`. Route Handlers only for public HTTP, webhooks and proxies.** Never call your own Route Handlers from Server Components, and never fetch through Server Actions. (#58, #61, #62)
6. **Auth lives in the data layer and in every action**, not in layouts or proxy. (#2, #58, #61, #71)
7. **One shared query key/options module per feature**, safe to import from both sides. (#60, #62, #39)
8. **Providers go on the narrowest subtree that needs them.** (#59, #37)

**Next.js disputes**
- **Where the domain code goes:** everything inside `app/` with `_components`/`_lib` (#1; DevDigest today) vs. `src/features/*` (#69) vs. FSD in `src/` with re-exporting pages (#70).
- **Where Server Actions go:** colocated with a route (`app/<route>/actions.ts`, #59, #60) vs. `features/<f>/actions.ts` (community guides).
- **Prefetching in RSC vs. client-only fetching** with TanStack: #60 and #62 show prefetch + `HydrationBoundary`, but #62 also says not to add it until needed.

---

## Consensus vs. disputes (input for the skill)

**Strong consensus (≥4 independent sources)**
1. **Colocate by default; promote when a second consumer appears.** (#20, #22, #23, #24, #13)
2. **Feature/domain folders beat folder-by-type** once an app is past small. (#10, #13, #16, #23, #26)
   Josh Comeau (#22) is the notable exception: he groups by function, inside per-component folders.
3. **Imports flow one way (shared → features → app). Features don't import each other.** Enforce it with lint. (#13, #16, #17, #23, #24, #47)
4. **Components render; logic lives in hooks or plain functions; data access lives in an API layer.** (#15, #29, #33, #35, #38)
5. **Server state ≠ UI state.** Keep server data in a query cache behind custom hooks; keep UI state local. (#37, #38, #39)
6. **Render is pure; derive, don't sync** (no derived state in Effects). (#5, #6, #7)
7. **"utils" is a smell when it's a junk drawer.** Name modules by purpose; keep feature-specific helpers inside the feature. (#17, #20, #53, #54)
8. **Don't abstract early** (AHA / wrong abstraction). (#25, #50, #51)

**Disputed / trade-offs (the skill must pick a stance)**
- **Barrel `index.ts` files:** against them in app code (#13, #43, #44, #45). For them as a feature's public API (#16, #18, #22, #23, #24).
  Middle ground: no barrels in app code; a single `index.ts` only at a real package or slice boundary, and only re-exports.
- **How far to take layering:** a plain `hooks/` + `api/` split (#13, #38) vs. explicit `application/` + `domain/` folders (#33, #34) vs. domain classes (#29).
  #33 itself says to add use cases only where real logic exists.
- **File casing:** kebab-case everywhere (#14, #23) vs. PascalCase components (#22). Every source agrees on "pick one and lint it" (#43, #49).
- **Container/presentational split:** historical (#35). Hooks have replaced it, but some still find it useful for testability.

## Question → sources map

| Question | Primary sources |
|---|---|
| Where do components live? | #1, #13, #16, #22, #23, #24 |
| How should components be split? | #4, #20, #22, #24, #25, #28, #55 |
| Where do constants go? | #12, #13 (`config/`), #16 (`config` segment), #22 (`constants.ts`), #23 |
| What goes to utils vs helpers vs lib? | #13, #17, #22, #23, #53, #54 |
| Where does business logic go? | #29, #32, #33, #34, #8, #30 |
| Where do API calls and data hooks go? | #2, #15, #38, #39, #40 |
| Where does state go? | #6, #9, #21, #37, #38 |
| Import rules and public APIs? | #13, #16, #17, #18, #24, #43, #47, #48 |
| Naming conventions? | #12, #14, #22, #23, #49 |
| Next.js: what goes in `app/` vs. outside it? | #1, #69, #70 |
| Next.js: where does `'use client'` go? | #3, #57, #63, #65, #66 |
| Next.js: reads, mutations, Route Handlers? | #2, #58, #61, #62, #67 |
| Next.js: talking to a separate backend? | #2 (HTTP APIs model), #58 (rewrites / proxy), #60, #61 |
| Next.js: where do auth checks go? | #2, #58, #61, #71 |
