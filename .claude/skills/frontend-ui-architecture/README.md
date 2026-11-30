# frontend-ui-architecture

Skill for **where code lives and what may depend on what** in the DevDigest `client/` (React 19 + Next.js 15 App Router): components, hooks, business logic, constants, types, tests, Server/Client boundaries, data-access layering.

**Version:** 1.2.0 · **Last reviewed:** 2026-11-30 · **Stack:** React 19, Next.js 15, TypeScript, TanStack Query 5, Zod 3

## Scope and non-overlap

| Topic | Owner |
|---|---|
| Placement, layering, dependency direction, component splitting, Server/Client placement | **this skill** |
| Component internals: hooks rules, memoization, derived state, a11y, anti-patterns | `react-best-practices` |
| Next.js file conventions, metadata, route handlers API, optimization | `next-best-practices` |
| Schema validation details | `zod` |
| Testing practice | `react-testing-library` |

If a rule exists in another skill, link to it; do not copy it here.

## Structure

```
frontend-ui-architecture/
  SKILL.md                         # entry: principles, decision table, rules (kept short)
  README.md                        # this file: scope, decisions, changelog, sources
  references/
    placement.md                   # promotion ladder, barrels, constants, helpers, types, naming
    layering.md                    # UI → hook → pure fn → API; state by kind; TanStack conventions
    nextjs-architecture.md         # RSC boundaries, thin routes, DAL/Actions/Handlers, env, i18n
```

## Design decisions

- **Mirrors the repo.** Placement rules codify what `client/AGENTS.md` already does (`_components/<Name>/`, `src/components`, `src/lib/hooks`, per-component `constants.ts`/`helpers.ts`/`styles.ts`).
- **Barrels:** per-component `index.ts` kept (repo convention); no new `export *` barrels; `lib/hooks/index.ts` grandfathered. Rationale: sources 1.2, 1.6, 1.10.
- **`utils` vs `helpers`:** no source distinguishes them; skill standardizes on `helpers.ts` (pure functions).
- **Data model:** repo uses the HTTP-API model (Fastify + TanStack). DAL/Server Actions guidance is conditional, not prescribed.
- **Next 15 vs 16:** 2026 docs describe Next 16; version-specific items are flagged in `nextjs-architecture.md`.

## Resolved decisions (1.1.0)

- **Query keys → plain inline arrays (user decision, 2026-11-30), no `queryOptions`/key factories.** Matches `lib/hooks/*` today, so no migration. The `queryOptions` benefit (reuse for server prefetch/`setQueryData`, 3.3) is marginal for a client-fetching app. Rules: generic→specific order, one shape per domain, shared keys as local consts.
- **DTO → view-model → `select` + pure function** (3.4: `select` is memoizable and gives partial subscriptions; `queryFn` stays raw so the cache holds the contract shape). Boundary validation stays in `@devdigest/shared` Zod contracts.
- **Boundary enforcement → none (user decision, 2026-11-30).** No ESLint/boundary tooling is added to `client/`; direction is checked manually in review.
- **Overlap with `react-best-practices`** → its "Code Organization" section now points here for placement; no rules were removed from it.

## Open decisions

- Revisit `queryOptions` if a feature starts prefetching on the Next server.

## Changelog

- **1.2.0** (2026-11-30) — query keys: dropped `queryOptions`, keep plain inline arrays (no migration).
- **1.1.1** (2026-11-30) — dropped the ESLint boundary recommendation per user decision; manual review check instead.
- **1.1.0** (2026-11-30) — resolved query-key, DTO-mapping, lint and overlap decisions (see above); `layering.md` and `placement.md` updated.
- **1.0.0** (2026-11-30) — initial version from research registry [`docs/research/frontend-best-practices-sources.md`](../../../docs/research/frontend-best-practices-sources.md).

## Sources

All URLs were opened successfully by research agents on 2026-11-30. Reliability: A official docs · B maintainer/well-known author · C community or dated. Takeaways per source are in the research registry. Known caveats: patterns.dev and Dan Abramov's container/presentational post were unreachable; several TkDodo posts target React Query v3/v4; 2026 Next.js docs describe v16.

### 1. Project structure & component placement

- **1.1** Next.js — Project structure and organization (Vercel, upd. 2026-07-21) — <https://nextjs.org/docs/app/getting-started/project-structure> _(reliability A)_
- **1.2** Bulletproof React — Project Structure (A. Alickovic) — <https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md> _(reliability B/C)_
- **1.3** Bulletproof React — State management, API layer — <https://github.com/alan2207/bulletproof-react/blob/master/docs/state-management.md> · <https://github.com/alan2207/bulletproof-react/blob/master/docs/api-layer.md> _(reliability B/C)_
- **1.4** Feature-Sliced Design — Overview — <https://feature-sliced.design/docs/get-started/overview> _(reliability B/C)_
- **1.5** FSD — Usage with Next.js — <https://feature-sliced.design/docs/guides/tech/with-nextjs> _(reliability B/C)_
- **1.6** FSD — Public API reference — <https://feature-sliced.design/docs/reference/public-api> _(reliability B)_
- **1.7** Kent C. Dodds — Colocation (2019-06-17) — <https://kentcdodds.com/blog/colocation> _(reliability B)_
- **1.8** React legacy docs — FAQ: File Structure — <https://legacy.reactjs.org/docs/faq-structure.html> _(reliability A (legacy))_
- **1.9** Robin Wieruch — React Folder Structure Best Practices (upd. 2026-05-05) — <https://www.robinwieruch.de/react-folder-structure/> _(reliability B)_
- **1.10** TkDodo — Please Stop Using Barrel Files (2024-07-26) — <https://tkdodo.eu/blog/please-stop-using-barrel-files> _(reliability B)_
- **1.11** Next.js — `optimizePackageImports` (upd. 2025-12-19) — <https://nextjs.org/docs/app/api-reference/config/next-config-js/optimizePackageImports> _(reliability A)_

### 2. Component design & splitting

- **2.1** react.dev — You Might Not Need an Effect — <https://react.dev/learn/you-might-not-need-an-effect> _(reliability A)_
- **2.2** react.dev — Choosing the State Structure — <https://react.dev/learn/choosing-the-state-structure> _(reliability A)_
- **2.3** react.dev — Thinking in React — <https://react.dev/learn/thinking-in-react> _(reliability A)_
- **2.4** react.dev — Passing Props (children) — <https://react.dev/learn/passing-props-to-a-component> _(reliability A)_
- **2.5** react.dev — Reusing Logic with Custom Hooks — <https://react.dev/learn/reusing-logic-with-custom-hooks> _(reliability A)_
- **2.6** react.dev — React Compiler — <https://react.dev/learn/react-compiler> _(reliability A)_
- **2.7** react.dev — `'use client'` — <https://react.dev/reference/rsc/use-client> _(reliability A)_
- **2.8** Josh Comeau — Making Sense of React Server Components (upd. 2025-05-09) — <https://www.joshwcomeau.com/react/server-components/> _(reliability B)_
- **2.9** Kent C. Dodds — When to useMemo and useCallback (2019) — <https://kentcdodds.com/blog/usememo-and-usecallback> _(reliability B (pre-Compiler))_
- **2.10** Kent C. Dodds — Compound Components with Hooks (2019) — <https://kentcdodds.com/blog/compound-components-with-react-hooks> _(reliability B)_
- **2.11** TkDodo — Don't over useState (2020) — <https://tkdodo.eu/blog/dont-over-use-state> _(reliability B)_
- **2.12** React TypeScript Cheatsheet — Function Components — <https://react-typescript-cheatsheet.netlify.app/docs/basic/getting-started/function_components> _(reliability C)_

### 3. Business logic, data fetching, state

- **3.1** TkDodo — Practical React Query — <https://tkdodo.eu/blog/practical-react-query> _(reliability B)_
- **3.2** TkDodo — Effective Query Keys — <https://tkdodo.eu/blog/effective-react-query-keys> _(reliability B)_
- **3.3** TanStack Query — Query Options — <https://tanstack.com/query/latest/docs/framework/react/guides/query-options> _(reliability A)_
- **3.4** TkDodo — Data Transformations — <https://tkdodo.eu/blog/react-query-data-transformations> _(reliability B)_
- **3.5** TkDodo — React Query and Forms — <https://tkdodo.eu/blog/react-query-and-forms> _(reliability B)_
- **3.6** TkDodo — React Query Error Handling — <https://tkdodo.eu/blog/react-query-error-handling> _(reliability B)_
- **3.7** react.dev — Scaling Up with Reducer and Context — <https://react.dev/learn/scaling-up-with-reducer-and-context> _(reliability A)_
- **3.8** Redux Style Guide — <https://redux.js.org/style-guide/> _(reliability A/B)_
- **3.9** Kent C. Dodds — Application State Management with React (2020) — <https://kentcdodds.com/blog/application-state-management-with-react> _(reliability B (dated))_
- **3.10** Zustand docs — <https://zustand.docs.pmnd.rs/> _(reliability A)_
- **3.11** react.dev — Error boundaries — <https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary> _(reliability A)_
- **3.12** React Hook Form — Schema validation — <https://react-hook-form.com/get-started#SchemaValidation> _(reliability A)_

### 4. Constants, TypeScript, testing, quality

- **4.1** TypeScript Handbook — Enums — <https://www.typescriptlang.org/docs/handbook/enums.html> _(reliability A)_
- **4.2** TSConfig — `strict` — <https://www.typescriptlang.org/tsconfig/#strict> _(reliability A)_
- **4.3** react.dev — Using TypeScript — <https://react.dev/learn/typescript> _(reliability A)_
- **4.4** T3 Env — Introduction — <https://env.t3.gg/docs/introduction> _(reliability B)_
- **4.5** Kent C. Dodds — Testing Trophy (2021) — <https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications> _(reliability B)_
- **4.6** Testing Library — Guiding Principles & Query Priority — <https://testing-library.com/docs/guiding-principles/> · <https://testing-library.com/docs/queries/about/#priority> _(reliability A)_
- **4.7** eslint-plugin-boundaries — <https://github.com/javierbrea/eslint-plugin-boundaries> _(reliability B)_
- **4.8** ESLint — `no-restricted-imports` — <https://eslint.org/docs/latest/rules/no-restricted-imports> _(reliability A)_
- **4.9** react.dev — eslint-plugin-react-hooks — <https://react.dev/reference/eslint-plugin-react-hooks> _(reliability A)_
- **4.10** Next.js — Lazy loading (upd. 2026-03-10) — <https://nextjs.org/docs/app/guides/lazy-loading> _(reliability A)_
- **4.11** MDN — HTML: a good basis for accessibility — <https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Accessibility/HTML> _(reliability A)_
- **4.12** W3C WAI-ARIA APG — Read Me First — <https://www.w3.org/WAI/ARIA/apg/practices/read-me-first/> _(reliability A)_
- **4.13** web.dev — Code splitting with React.lazy — <https://web.dev/articles/code-splitting-suspense> _(reliability A/B)_
- **4.14** Tailwind — Styling with utility classes — <https://tailwindcss.com/docs/styling-with-utility-classes> _(reliability A)_

### 5. Next.js App Router architecture

- **5.1** Next.js — Server and Client Components (upd. 2026-10-05) — <https://nextjs.org/docs/app/getting-started/server-and-client-components> _(reliability A)_
- **5.2** Next.js — The Server and Client Boundary (2026-10-05) — <https://nextjs.org/docs/app/guides/server-and-client-boundary> _(reliability A)_
- **5.3** Next.js — How to think about data security (2026-11-18) — <https://nextjs.org/docs/app/guides/data-security> _(reliability A)_
- **5.4** Next.js blog — How to think about security in Next.js (S. Markbåge, 2023-10-23) — <https://nextjs.org/blog/security-nextjs-server-components-actions> _(reliability A (dated: Next 14))_
- **5.5** Next.js — Mutating Data (2026-10-15) — <https://nextjs.org/docs/app/getting-started/mutating-data> _(reliability A)_
- **5.6** Next.js — Server Actions and Mutations (2026-11-18) — <https://nextjs.org/docs/app/guides/server-actions> _(reliability A)_
- **5.7** Next.js — Authentication (2026-09-16) — <https://nextjs.org/docs/app/guides/authentication> _(reliability A)_
- **5.8** Next.js — Backend for Frontend (2026-11-06) — <https://nextjs.org/docs/app/guides/backend-for-frontend> _(reliability A)_
- **5.9** Next.js — Project structure and organization (2026-07-21) — <https://nextjs.org/docs/app/getting-started/project-structure> _(reliability A)_
- **5.10** Next.js — Error Handling (2026-10-15) — <https://nextjs.org/docs/app/getting-started/error-handling> _(reliability A)_
- **5.11** Next.js — proxy.js / middleware (2026-11-18) — <https://nextjs.org/docs/app/api-reference/file-conventions/proxy> _(reliability A (Next 16 naming))_
- **5.12** Next.js — Parallel Routes (2026-10-15) — <https://nextjs.org/docs/app/api-reference/file-conventions/parallel-routes> _(reliability A)_
- **5.13** Next.js — Environment Variables (2026-08-25) — <https://nextjs.org/docs/app/guides/environment-variables> _(reliability A)_
- **5.14** TanStack Query — Advanced Server Rendering — <https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr> _(reliability A/B)_
- **5.15** Next.js — Testing + Vitest guide (2026-02-03 / 2026-08-25) — <https://nextjs.org/docs/app/guides/testing> · <https://nextjs.org/docs/app/guides/testing/vitest> _(reliability A)_
- **5.16** next-intl — App Router getting started — <https://next-intl.dev/docs/getting-started/app-router> _(reliability A/B)_
- **5.17** next-intl — Routing middleware — <https://next-intl.dev/docs/routing/middleware> _(reliability A/B)_
- **5.18** react.dev — Server Components — <https://react.dev/reference/rsc/server-components> _(reliability A)_

