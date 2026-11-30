# Frontend / React best practices — source registry

Research date: 2026-11-30. Purpose: raw material for a future skill (`frontend-architecture`) and its README "Sources" section.
All URLs were fetched successfully by the research agents on that date. Takeaways are paraphrased from fetched pages; re-check exact wording before quoting.
Reliability: **A** = official docs · **B** = maintainer / well-known author, evidence-backed · **C** = community opinion / dated.

## 1. Project structure & component placement

| # | Source | URL | Rel. | Key takeaways |
|---|--------|-----|------|---------------|
| 1.1 | Next.js — Project structure and organization (Vercel, upd. 2026-07-21) | https://nextjs.org/docs/app/getting-started/project-structure | A | Unopinionated; three valid strategies (code outside `app`, shared folders in `app`, split by feature/route) — "pick one, be consistent". Route is public only with `page`/`route`; `_private` folders and `(route groups)` are organizational only; `src/` optional. |
| 1.2 | Bulletproof React — Project Structure (A. Alickovic) | https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md | B/C | `features/<name>/{api,components,hooks,stores,types,utils}` + shared `components/hooks/lib/utils/types/config`. One-way imports shared → features → app; no cross-feature imports (ESLint-enforced); advises against barrels. |
| 1.3 | Bulletproof React — State management, API layer | https://github.com/alan2207/bulletproof-react/blob/master/docs/state-management.md · https://github.com/alan2207/bulletproof-react/blob/master/docs/api-layer.md | B/C | Five state kinds (component, application, server cache, form, URL), each with its own tool. One API client instance; one module per request (types + schema + fetcher + hook). `utils` = pure helpers, `lib` = configured 3rd-party libs. |
| 1.4 | Feature-Sliced Design — Overview | https://feature-sliced.design/docs/get-started/overview | B/C | Layers app/pages/widgets/features/entities/shared; slices by domain, segments (`ui`,`api`,`model`,`lib`,`config`). Imports only downward. Rigid, ceremony-heavy. |
| 1.5 | FSD — Usage with Next.js | https://feature-sliced.design/docs/guides/tech/with-nextjs | B/C | Rename layers `_app`/`_pages` to avoid clash; route files are thin re-exports. |
| 1.6 | FSD — Public API reference | https://feature-sliced.design/docs/reference/public-api | B | Slice public API via `index`; avoid `export *`; candid barrel risks (cycles, tree-shaking, slow dev server). |
| 1.7 | Kent C. Dodds — Colocation (2019-06-17) | https://kentcdodds.com/blog/colocation | B | "Place code as close to where it's relevant as possible." Tests, styles, state, helpers beside the consumer; e2e at root. |
| 1.8 | React legacy docs — FAQ: File Structure | https://legacy.reactjs.org/docs/faq-structure.html | A (legacy) | No prescribed structure; by feature or by type; limit nesting ~3–4; "don't overthink it". |
| 1.9 | Robin Wieruch — React Folder Structure Best Practices (upd. 2026-05-05) | https://www.robinwieruch.de/react-folder-structure/ | B | Incremental growth path; promote code to shared on 2nd consumer; one-way boundaries; component folder = component + tests + styles. |
| 1.10 | TkDodo — Please Stop Using Barrel Files (2024-07-26) | https://tkdodo.eu/blog/please-stop-using-barrel-files | B | Barrels → cycles, slow dev/test; measured ~68% fewer loaded modules in a Next app after removal. Fit libraries, not app code. |
| 1.11 | Next.js — `optimizePackageImports` (upd. 2025-12-19) | https://nextjs.org/docs/app/api-reference/config/next-config-js/optimizePackageImports | A | Mitigates 3rd-party barrel cost only; not a licence for big internal barrels. |

## 2. Component design & splitting

| # | Source | URL | Rel. | Key takeaways |
|---|--------|-----|------|---------------|
| 2.1 | react.dev — You Might Not Need an Effect | https://react.dev/learn/you-might-not-need-an-effect | A | Derive in render; user-triggered logic in event handlers; reset state via `key`; Effects only for external sync. |
| 2.2 | react.dev — Choosing the State Structure | https://react.dev/learn/choosing-the-state-structure | A | No redundant/derived state; store IDs not objects; don't mirror props. |
| 2.3 | react.dev — Thinking in React | https://react.dev/learn/thinking-in-react | A | One concern per component; boundaries follow data model/UI layers; no numeric size rule. |
| 2.4 | react.dev — Passing Props (children) | https://react.dev/learn/passing-props-to-a-component | A | `children` as slot; JSX-valued props for multiple slots. |
| 2.5 | react.dev — Reusing Logic with Custom Hooks | https://react.dev/learn/reusing-logic-with-custom-hooks | A | Name hooks by purpose; no `useMount`; don't wrap a lone `useState`; no `use` prefix without hooks inside. |
| 2.6 | react.dev — React Compiler | https://react.dev/learn/react-compiler | A | Automatic memoization; manual `useMemo/useCallback/memo` become optional. |
| 2.7 | react.dev — `'use client'` | https://react.dev/reference/rsc/use-client | A | Server by default; push `'use client'` low; serializable props; pass server content via `children`. |
| 2.8 | Josh Comeau — Making Sense of React Server Components (upd. 2025-05-09) | https://www.joshwcomeau.com/react/server-components/ | B | RSC complements SSR; client components can't import server ones — restructure. |
| 2.9 | Kent C. Dodds — When to useMemo and useCallback (2019) | https://kentcdodds.com/blog/usememo-and-usecallback | B (pre-Compiler) | Measure first; memo for referential equality / expensive work. |
| 2.10 | Kent C. Dodds — Compound Components with Hooks (2019) | https://kentcdodds.com/blog/compound-components-with-react-hooks | B | Compound components + context avoid prop explosion. |
| 2.11 | TkDodo — Don't over useState (2020) | https://tkdodo.eu/blog/dont-over-use-state | B | Don't store derived values; a setter used only in an effect means the state is redundant. |
| 2.12 | React TypeScript Cheatsheet — Function Components | https://react-typescript-cheatsheet.netlify.app/docs/basic/getting-started/function_components | C | `React.FC` not needed; `interface` for exported props. |

## 3. Business logic, data fetching, state

| # | Source | URL | Rel. | Key takeaways |
|---|--------|-----|------|---------------|
| 3.1 | TkDodo — Practical React Query | https://tkdodo.eu/blog/practical-react-query | B | Wrap `useQuery` in custom hooks; server data lives in the cache, never copied into `useState`. |
| 3.2 | TkDodo — Effective Query Keys | https://tkdodo.eu/blog/effective-react-query-keys | B | Key factory per feature, colocated `queries.ts`, generic→specific order. |
| 3.3 | TanStack Query — Query Options | https://tanstack.com/query/latest/docs/framework/react/guides/query-options | A | `queryOptions` bundles key+fn, one definition for `useQuery`/prefetch/`setQueryData`. |
| 3.4 | TkDodo — Data Transformations | https://tkdodo.eu/blog/react-query-data-transformations | B | DTO mapping: backend, `queryFn`, or `select` (generally best); depends on situation. |
| 3.5 | TkDodo — React Query and Forms | https://tkdodo.eu/blog/react-query-and-forms | B | Forms are the deliberate exception to "don't copy server state". |
| 3.6 | TkDodo — React Query Error Handling | https://tkdodo.eu/blog/react-query-error-handling | B | Throw in `queryFn`; `throwOnError` fn; global `QueryCache.onError` for toasts. v5: per-query `onError` removed. |
| 3.7 | react.dev — Scaling Up with Reducer and Context | https://react.dev/learn/scaling-up-with-reducer-and-context | A | `useReducer` + 2 contexts + `useX()` hooks as built-in scaling pattern. |
| 3.8 | Redux Style Guide | https://redux.js.org/style-guide/ | A/B | Only app-wide state in store; organize by feature; derive via selectors; RTK Query for fetching. |
| 3.9 | Kent C. Dodds — Application State Management with React (2020) | https://kentcdodds.com/blog/application-state-management-with-react | B (dated) | Local first, lift, composition before context; server data = cache. |
| 3.10 | Zustand docs | https://zustand.docs.pmnd.rs/ | A | Small provider-less store with selectors. Describes the tool; doesn't say when to choose it. |
| 3.11 | react.dev — Error boundaries | https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary | A | Catch render errors only; event handlers need try/catch; class-only (or `react-error-boundary`). |
| 3.12 | React Hook Form — Schema validation | https://react-hook-form.com/get-started#SchemaValidation | A | `zodResolver`; check `@hookform/resolvers` ↔ Zod version pairing (repo pins Zod 3.x). |

## 4. Constants, TypeScript, testing, quality, performance

| # | Source | URL | Rel. | Key takeaways |
|---|--------|-----|------|---------------|
| 4.1 | TypeScript Handbook — Enums | https://www.typescriptlang.org/docs/handbook/enums.html | A | "You may not need an enum" — `as const` object + derived union. Mild preference, not a ban. |
| 4.2 | TSConfig — `strict` | https://www.typescriptlang.org/tsconfig/#strict | A | Enable `strict`; new checks may arrive with TS upgrades. |
| 4.3 | react.dev — Using TypeScript | https://react.dev/learn/typescript | A | Props types in component file; discriminated unions for state; context `T \| null` + throwing hook. |
| 4.4 | T3 Env — Introduction | https://env.t3.gg/docs/introduction | B | Schema-validated env, server/client split; why bare `parse(process.env)` falls short in Next. |
| 4.5 | Kent C. Dodds — Testing Trophy (2021) | https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications | B | Mostly integration; terminology contested. |
| 4.6 | Testing Library — Guiding Principles & Query Priority | https://testing-library.com/docs/guiding-principles/ · https://testing-library.com/docs/queries/about/#priority | A | Test like users; `getByRole` first, `getByTestId` last. |
| 4.7 | eslint-plugin-boundaries | https://github.com/javierbrea/eslint-plugin-boundaries | B | Declare element types; enforce allowed imports. Config shape changed across majors — check installed version. |
| 4.8 | ESLint — `no-restricted-imports` | https://eslint.org/docs/latest/rules/no-restricted-imports | A | Pattern-based restrictions; enough for lightweight layering without extra plugins. |
| 4.9 | react.dev — eslint-plugin-react-hooks | https://react.dev/reference/eslint-plugin-react-hooks | A | `recommended` includes Compiler-derived rules (`purity`, `immutability`, `set-state-in-effect`…). Page labelled "rc" when fetched. |
| 4.10 | Next.js — Lazy loading (upd. 2026-03-10) | https://nextjs.org/docs/app/guides/lazy-loading | A | Server Components auto-split; `next/dynamic` for client; `ssr:false` not allowed in Server Components. |
| 4.11 | MDN — HTML: a good basis for accessibility | https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Accessibility/HTML | A | Native elements first, landmarks, visible focus. |
| 4.12 | W3C WAI-ARIA APG — Read Me First | https://www.w3.org/WAI/ARIA/apg/practices/read-me-first/ | A | "No ARIA is better than bad ARIA." |
| 4.13 | web.dev — Code splitting with React.lazy | https://web.dev/articles/code-splitting-suspense | A/B | Split routes first; error boundary for chunk-load failures. **Ignore its SSR/Suspense note (outdated).** |
| 4.14 | Tailwind — Styling with utility classes | https://tailwindcss.com/docs/styling-with-utility-classes | A | Extract components, not `@apply`; theme variables as tokens. |

## 5. Next.js App Router — architecture (not performance)

> Project is on **Next 15**. Pages dated 2026 describe **Next 16** (`middleware` → `proxy`, Cache Components, `updateTag`, `catchError`). Verify each against Next 15 before turning it into a rule. The repo already has the `next-best-practices` skill (file conventions, RSC boundaries, data patterns); this block is the architectural layer on top of it.

| # | Source | URL | Rel. | Key takeaways |
|---|--------|-----|------|---------------|
| 5.1 | Next.js — Server and Client Components (upd. 2026-10-05) | https://nextjs.org/docs/app/getting-started/server-and-client-components | A | `'use client'` only on interactive leaves; server components passed as `children` stay server-rendered; providers in a client wrapper as deep as possible; `server-only`/`client-only` guards; thin `'use client'` wrappers for 3rd-party components. |
| 5.2 | Next.js — The Server and Client Boundary (2026-10-05) | https://nextjs.org/docs/app/guides/server-and-client-boundary | A | Imports and serializable props cross the boundary; owner vs parent; static-member compound components (`Menu.Item`) break across it — use named exports. |
| 5.3 | Next.js — How to think about data security (2026-11-18) | https://nextjs.org/docs/app/guides/data-security | A | Three models (HTTP API, **Data Access Layer**, component-level); pick one, don't mix. DAL = `server-only`, authz inside, minimal DTOs, only place reading `process.env`. Actions stay thin and delegate to DAL; re-verify auth/ownership in each action. |
| 5.4 | Next.js blog — How to think about security in Next.js (S. Markbåge, 2023-10-23) | https://nextjs.org/blog/security-nextjs-server-components-actions | A (dated: Next 14) | Origin of DAL + DTO. Server Action args are hostile input (validate with Zod); middleware/`route.ts` are audit-heavy escape hatches. |
| 5.5 | Next.js — Mutating Data (2026-10-15) | https://nextjs.org/docs/app/getting-started/mutating-data | A | Actions in a separate `'use server'` file or inline in Server Components; client components only import them. Auth check first; `revalidate*` before `redirect` (it throws); `useActionState`. |
| 5.6 | Next.js — Server Actions and Mutations (2026-11-18) | https://nextjs.org/docs/app/guides/server-actions | A | Actions are queued sequentially → mutations only, never reads. Accept an ID + change and re-read ownership from the session; schema validation checks shape only. |
| 5.7 | Next.js — Authentication (2026-09-16) | https://nextjs.org/docs/app/guides/authentication | A | `verifySession()` in the DAL (wrapped in `cache()`); **no auth gates in layouts** (they don't re-render on navigation); proxy only for optimistic checks. Examples use Zod v4 syntax — repo pins Zod 3.x. |
| 5.8 | Next.js — Backend for Frontend (2026-11-06) | https://nextjs.org/docs/app/guides/backend-for-frontend | A | Route Handlers = public HTTP for webhooks/OAuth/non-HTML/proxying/external clients. Don't fetch your own Route Handlers from Server Components — call the data layer directly. |
| 5.9 | Next.js — Project structure and organization (2026-07-21) | https://nextjs.org/docs/app/getting-started/project-structure | A | (Also 1.1.) Component hierarchy layout > template > error > loading > not-found > page; route groups scope layouts/`loading.tsx`. |
| 5.10 | Next.js — Error Handling (2026-10-15) | https://nextjs.org/docs/app/getting-started/error-handling | A | Expected errors = return values (`useActionState`); unexpected → nested `error.tsx`; `notFound()`; `global-error.tsx` needs `html`/`body`; boundaries miss event-handler errors. |
| 5.11 | Next.js — proxy.js / middleware (2026-11-18) | https://nextjs.org/docs/app/api-reference/file-conventions/proxy | A (Next 16 naming) | Last-resort layer: redirects, rewrites, headers, optimistic checks. Matcher exclusions also skip Server Action POSTs → always auth inside the action. Repo (Next 15) still uses `middleware.ts`. |
| 5.12 | Next.js — Parallel Routes (2026-10-15) | https://nextjs.org/docs/app/api-reference/file-conventions/parallel-routes | A | `@slot` props, `default.js` fallback; with intercepting routes → URL-addressable modals with own loading/error; conditional slots still fetch → authorize inside. |
| 5.13 | Next.js — Environment Variables (2026-08-25) | https://nextjs.org/docs/app/guides/environment-variables | A | Server-only by default; `NEXT_PUBLIC_` frozen at build time; dynamic `process.env[x]` not inlined. (Repo's `NEXT_PUBLIC_API_BASE` falls under this.) |
| 5.14 | TanStack Query — Advanced Server Rendering | https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr | A/B | New `QueryClient` per server request; prefetch in Server Components → `dehydrate` → `<HydrationBoundary>` → `useSuspenseQuery` in client. Treat server components as a prefetch place. **Fetched via summary — verify API names on the page.** |
| 5.15 | Next.js — Testing + Vitest guide (2026-02-03 / 2026-08-25) | https://nextjs.org/docs/app/guides/testing · https://nextjs.org/docs/app/guides/testing/vitest | A | Vitest doesn't support async Server Components → keep logic in DAL/pure functions, async RSC thin, cover them with E2E. |
| 5.16 | next-intl — App Router getting started | https://next-intl.dev/docs/getting-started/app-router | A/B | `i18n/request.ts` + `getRequestConfig`; `NextIntlClientProvider` in root layout; `getTranslations` in server components; `[locale]` routing optional. |
| 5.17 | next-intl — Routing middleware | https://next-intl.dev/docs/routing/middleware | A/B | Locale negotiation, matcher must exclude API/`_next`/files; `proxy.ts` in Next 16. |
| 5.18 | react.dev — Server Components | https://react.dev/reference/rsc/server-components | A | Async components; start a promise on the server and pass to a client component reading it with `use()` in Suspense; `"use server"` is for Server Functions, not components. |

**Next.js synthesis**
1. Server Components by default; `'use client'` on small leaves; compose through `children`/slots; providers in client wrapper files, deep in the tree.
2. One `server-only` Data Access Layer: authz + DTOs; pages stay thin; never fetch your own Route Handlers from RSC.
3. Server Actions = mutations only; each is a public POST: validate (Zod), authenticate/authorize, revalidate, return minimal data/errors; delegate to the DAL.
4. Middleware/proxy is an optimistic pre-filter, never the security boundary; no auth gates in layouts.
5. Route Handlers only for external consumers (webhooks, OAuth, non-HTML, BFF).
6. Expected errors as return values; unexpected → `error.tsx`/`not-found.tsx` per segment; parallel + intercepting routes for modals.
7. TanStack Query: server prefetches, client owns later updates (hydrate pattern); Next docs lean on RSC for reads.
8. Env: server-only by default; `NEXT_PUBLIC_` frozen at build; only the DAL touches secrets.
9. Test async RSC via E2E; keep logic in DAL/pure functions.

**Next.js disagreements / gaps**
- No official winner for folder strategy; `"use server"` actions inline vs actions file vs DAL (docs show all; data-security guide favors thin actions → DAL).
- Next docs favor RSC for reads; TanStack docs favor prefetch+hydrate. Agreement: server prefetches, client owns updates.
- **Relevance to this repo:** `client/` calls a separate Fastify API through `src/lib/api.ts` + TanStack hooks (client-side fetching). The DAL / Server Actions / `server-only` guidance applies only if/when pages start fetching on the server or mutating through actions — the skill should say which model the repo uses (HTTP-API model) rather than prescribe DAL blindly.
- Not found: Lee Robinson / Josh Comeau / Vercel-blog pieces on feature-module layering; community workarounds for testing async RSC; `loading.tsx` and intercepting-routes pages were not fetched directly.
- Pages describe Next 16; verify against Next 15 (proxy rename, Cache Components, `updateTag`, `catchError`).

## 6. Synthesis (consensus → skill rules)

1. **Colocate, promote on 2nd use.** Start next to the consumer (component folder: component, tests, styles, local `constants`/`helpers`); move to shared only when a second feature needs it.
2. **Feature-oriented, one-way dependencies:** shared → features → app; no cross-feature imports; enforce with `no-restricted-imports` / `eslint-plugin-boundaries`, not convention alone.
3. **Route files are thin** (Next App Router): page composes feature components; feature UI in `_components` or `features/`.
4. **Split components by single concern**, not by line count; extract on reuse, growing complexity, or own state. Composition (`children`, slots, compound) before prop explosion.
5. **Logic layering:** component → feature hook (stateful/effectful) → pure functions (`utils`/domain, no React, no I/O) ; I/O only in the API layer (single client). Components never call `fetch`.
6. **State by kind:** server cache (TanStack Query) · local UI (`useState`/`useReducer`) · shared client (context → Zustand) · form (form lib + Zod) · URL. Derive, don't store.
7. **Constants:** local by default; `as const` object + derived union instead of enums; validate env once with a schema.
8. **Barrels:** avoid in app code and `shared/ui`; at most a narrow per-feature public entry, no `export *`.
9. **Memoization:** measure first; with React Compiler on, manual memo is mostly unnecessary.
10. **Tests beside source, behaviour-focused, role-based queries;** e2e at the root.

## 7. Disagreements & gaps (decide explicitly in the skill)

- **Barrels:** Bulletproof/TkDodo against; FSD requires index public API but warns about costs. → Decision needed.
- **Global `utils/constants/` vs colocation:** Dodds vs Bulletproof. Reconcile with "local first, promote on 2nd use".
- **Next layout:** three official options; Bulletproof/FSD prefer `src/features` + thin `app/`; many teams use route-colocated `_components`. **This repo already uses route-colocated `_components/<Name>/` + `src/components/` + `src/lib/hooks`** (see `client/AGENTS.md`) — the skill should codify that rather than fight it.
- **Query keys:** TkDodo key factories (2021) vs `queryOptions` (official, newer). Pick one.
- **DTO mapping layer:** `queryFn` vs `select` vs schema-validated request module. Pick one.
- **Memoization advice** from 2019 posts is partly superseded by the Compiler.
- **No primary source found for:** `utils` vs `helpers` naming (treat as synonyms, pick one), CSS Modules colocation, formal service/domain-layer architecture in React (community convention only), single `config.ts` vs per-feature constants.
- **Unreachable during research:** patterns.dev (DNS failure), Dan Abramov's "Presentational and Container Components" (Medium 403); TotalTypeScript enum pages (404). Mark Erikson's component-splitting writing was not reached.
- Several TkDodo posts target React Query v3/v4 — verify v5 specifics (`isPending`, `throwOnError`, `queryOptions`).
