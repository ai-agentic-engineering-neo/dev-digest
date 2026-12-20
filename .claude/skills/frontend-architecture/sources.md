# Frontend Architecture: sources

Every link used in the research, read on 2026-12-20, some only in part. The main ones are in [README.md](README.md). We don't follow all of them, so for what to do, read `SKILL.md`.

- **[background]**: read, but no rule depends on it.
- **[seminal]**: older, still widely cited.
- **[older]**: dated, use with care.
- **[low authority]**: one person's post.

## Official documentation: React

- [Thinking in React](https://react.dev/learn/thinking-in-react), React team. When to split components; what counts as state.
- [Your First Component](https://react.dev/learn/your-first-component), React team. Several small components per file; no nested definitions.
- [Importing and Exporting Components](https://react.dev/learn/importing-and-exporting-components), React team. Splitting into files; default versus named exports.
- [Keeping Components Pure](https://react.dev/learn/keeping-components-pure), React team. Side effects in handlers. [background]
- [Sharing State Between Components](https://react.dev/learn/sharing-state-between-components), React team. Lifting state; one owner per state.
- [Choosing the State Structure](https://react.dev/learn/choosing-the-state-structure), React team. Five state-shape principles.
- [Extracting State Logic into a Reducer](https://react.dev/learn/extracting-state-logic-into-a-reducer), React team. When to use reducers. [background]
- [Passing Data Deeply with Context](https://react.dev/learn/passing-data-deeply-with-context), React team. Props and children before context; good uses of context.
- [Scaling Up with Reducer and Context](https://react.dev/learn/scaling-up-with-reducer-and-context), React team. Single context file. [background]
- [Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks), React team. Hook versus function; when to extract; naming; some duplication is fine.
- [You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect), React team. Logic in render, handlers or Effects.
- [Removing Effect Dependencies](https://react.dev/learn/removing-effect-dependencies), React team. Static values outside component.
- [Using TypeScript](https://react.dev/learn/typescript), React team. Props typing. [background]
- [Build a React app from Scratch](https://react.dev/learn/build-a-react-app-from-scratch), React team. Names TanStack Query. [background]
- [Component](https://react.dev/reference/react/Component), React team. Error boundary granularity.
- [Rules of React](https://react.dev/reference/rules), React team. Rule overview. [background]
- [Components and Hooks must be pure](https://react.dev/reference/rules/components-and-hooks-must-be-pure), React team. Purity, immutability. [background]
- [React calls Components and Hooks](https://react.dev/reference/rules/react-calls-components-and-hooks), React team. No hook injection. [background]
- ['use client'](https://react.dev/reference/rsc/use-client), React team. Module boundary, value imports.
- [use](https://react.dev/reference/react/use), React team. `use` versus `useContext`; read in part. [background]
- [forwardRef](https://react.dev/reference/react/forwardRef), React team. `forwardRef` deprecation note; read in part. [background]
- [File Structure](https://legacy.reactjs.org/docs/faq-structure.html), React team. No opinion on folders; colocation; nesting limit. Retired site, React 18.2. [older]

## Official documentation: Next.js 15 documentation (preferred links for this stack)

- [Project structure and organization (v15)](https://nextjs.org/docs/15/app/getting-started/project-structure), Vercel / Next.js. updated 2025-10-10. Unopinionated stance, colocation, private folders, route groups, three strategies.
- [Server and Client Components (v15)](https://nextjs.org/docs/15/app/getting-started/server-and-client-components), Vercel / Next.js. updated 2025-07-11. Client boundary, children as slots, providers.
- [Fetching Data (v15)](https://nextjs.org/docs/15/app/getting-started/fetching-data), Vercel / Next.js. React Query and SWR in Client Components; read in part.
- [Error Handling (v15)](https://nextjs.org/docs/15/app/getting-started/error-handling), Vercel / Next.js. Error handling with `reset`. [background]
- [error.js (v15)](https://nextjs.org/docs/15/app/api-reference/file-conventions/error), Vercel / Next.js. updated 2025-10-10. `reset` prop.
- [Route Handlers and Middleware (v15)](https://nextjs.org/docs/15/app/getting-started/route-handlers-and-middleware), Vercel / Next.js. updated 2025-09-23. Middleware in 15. [background]
- [Data security (v15)](https://nextjs.org/docs/15/app/guides/data-security), Vercel / Next.js. updated 2025-09-23. Three data approaches; HTTP APIs for separate backends; do not mix.
- [Backend for Frontend (v15)](https://nextjs.org/docs/15/app/guides/backend-for-frontend), Vercel / Next.js. updated 2025-10-10. Limits of Route Handlers; Server Components fetch from the source.
- [use cache (v15)](https://nextjs.org/docs/15/app/api-reference/directives/use-cache), Vercel / Next.js. updated 2025-07-17. Experimental in 15.

## Official documentation: Next.js current documentation (describes 16.x)

- [Project structure and organization](https://nextjs.org/docs/app/getting-started/project-structure), Vercel / Next.js. updated 2026-07-21. Same guidance as the version 15 page; `lib` and `components` are placeholder names. [background]
- [Installation](https://nextjs.org/docs/app/getting-started/installation), Vercel / Next.js. updated 2026-12-04. `@/*` alias. [background]
- [Layouts and Pages](https://nextjs.org/docs/app/getting-started/layouts-and-pages), Vercel / Next.js. updated 2026-08-25. Layout and page roles; `searchParams` versus `useSearchParams`. [background]
- [Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components), Vercel / Next.js. updated 2026-11-25. Client boundary, providers, `server-only`.
- [Fetching Data](https://nextjs.org/docs/app/getting-started/fetching-data), Vercel / Next.js. updated 2026-09-01. Fetch locations.
- [Mutating Data](https://nextjs.org/docs/app/getting-started/mutating-data), Vercel / Next.js. updated 2026-10-14. Server Function placement. [background]
- [Error Handling](https://nextjs.org/docs/app/getting-started/error-handling), Vercel / Next.js. updated 2026-10-15. Expected versus unexpected errors.
- [Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers), Vercel / Next.js. updated 2026-12-15. Conflict with page.
- [Proxy](https://nextjs.org/docs/app/getting-started/proxy), Vercel / Next.js. updated 2026-10-29. One file, split modules. [background]
- [CSS](https://nextjs.org/docs/app/getting-started/css), Vercel / Next.js. updated 2026-12-15. Style file placement.
- [page.js](https://nextjs.org/docs/app/api-reference/file-conventions/page), Vercel / Next.js. updated 2026-12-01. Page contract; default export.
- [layout.js](https://nextjs.org/docs/app/api-reference/file-conventions/layout), Vercel / Next.js. updated 2026-12-01. Layout limits.
- [template.js](https://nextjs.org/docs/app/api-reference/file-conventions/template), Vercel / Next.js. updated 2026-03-05. Remount behaviour. [background]
- [loading.js](https://nextjs.org/docs/app/api-reference/file-conventions/loading), Vercel / Next.js. updated 2026-10-30. Suspense scope.
- [error.js](https://nextjs.org/docs/app/api-reference/file-conventions/error), Vercel / Next.js. updated 2026-10-15. Boundary scope, `retry`.
- [not-found.js](https://nextjs.org/docs/app/api-reference/file-conventions/not-found), Vercel / Next.js. updated 2026-11-23. 404 files.
- [route.js](https://nextjs.org/docs/app/api-reference/file-conventions/route), Vercel / Next.js. updated 2026-12-15. Version history. [background]
- [Route Groups](https://nextjs.org/docs/app/api-reference/file-conventions/route-groups), Vercel / Next.js. updated 2025-06-16. Grouping and caveats. [background]
- [src folder](https://nextjs.org/docs/app/api-reference/file-conventions/src-folder), Vercel / Next.js. updated 2025-10-17. What stays in the root. [background]
- [proxy.js](https://nextjs.org/docs/app/api-reference/file-conventions/proxy), Vercel / Next.js. updated 2026-12-01. Rename, "last resort".
- [use client](https://nextjs.org/docs/app/api-reference/directives/use-client), Vercel / Next.js. updated 2026-10-05. Where the directive goes. [background]
- [use server](https://nextjs.org/docs/app/api-reference/directives/use-server), Vercel / Next.js. updated 2026-11-23. Async-only exports. [background]
- [use cache](https://nextjs.org/docs/app/api-reference/directives/use-cache), Vercel / Next.js. updated 2026-12-04. Stabilized in 16.
- [catchError](https://nextjs.org/docs/app/api-reference/functions/catchError), Vercel / Next.js. updated 2026-10-14. Component-level boundaries. [background]
- [useSearchParams](https://nextjs.org/docs/app/api-reference/functions/use-search-params), Vercel / Next.js. updated 2026-10-19. Suspense behaviour.
- [TypeScript](https://nextjs.org/docs/app/api-reference/config/typescript), Vercel / Next.js. updated 2026-12-01. Typed links with `typedRoutes`.
- [typedRoutes](https://nextjs.org/docs/app/api-reference/config/next-config-js/typedRoutes), Vercel / Next.js. updated 2025-08-19. Option is stable.
- [Data Security](https://nextjs.org/docs/app/guides/data-security), Vercel / Next.js. updated 2026-11-11. Data approaches; validating client input; secrets; server enforcement.
- [Backend for Frontend](https://nextjs.org/docs/app/guides/backend-for-frontend), Vercel / Next.js. updated 2026-12-04. Route Handlers' place, proxying. [background]
- [Authentication](https://nextjs.org/docs/app/guides/authentication), Vercel / Next.js. updated 2026-12-03. Layout auth caveat, DTO.
- [Environment Variables](https://nextjs.org/docs/app/guides/environment-variables), Vercel / Next.js. updated 2026-12-15. `NEXT_PUBLIC_` inlining and build-time freezing.
- [The Server and Client Boundary](https://nextjs.org/docs/app/guides/server-and-client-boundary), Vercel / Next.js. updated 2026-10-05. Crossing rules, compound components.
- [Server Actions](https://nextjs.org/docs/app/guides/server-actions), Vercel / Next.js. updated 2026-11-11. Serial dispatch, security. [background]
- [Single-page applications](https://nextjs.org/docs/app/guides/single-page-applications), Vercel / Next.js. updated 2026-12-01. Client-heavy apps. [background]
- [Client-side data fetching](https://nextjs.org/docs/app/guides/client-side-data-fetching), Vercel / Next.js. updated 2026-10-12. When to use a library. [background]
- [Client-side data with TanStack Query](https://nextjs.org/docs/app/guides/client-side-data-fetching/tanstack-query), Vercel / Next.js. updated 2026-10-12. Provider, query contract.
- [Vitest](https://nextjs.org/docs/app/guides/testing/vitest), Vercel / Next.js. updated 2026-11-17. Colocated tests allowed.
- [Production checklist](https://nextjs.org/docs/app/guides/production-checklist), Vercel / Next.js. updated 2026-11-25. Route Handlers for client access.
- [Upgrading to 16](https://nextjs.org/docs/app/guides/upgrading/version-16), Vercel / Next.js. updated 2026-12-15. 15 to 16 changes.
- [AI Coding Agents](https://nextjs.org/docs/app/guides/ai-agents), Vercel / Next.js. updated 2026-12-15. Bundled docs vs skills.
- [How to Think About Security in Next.js](https://nextjs.org/blog/security-nextjs-server-components-actions), Sebastian Markbåge, Next.js. 2023-10-23. Why HTTP APIs suit separate backends. [background]
- [Next.js 16](https://nextjs.org/blog/next-16), Jimmy Lai, Josh Story, Tim Neutkens, Sebastian Markbåge. 2025-10-21. Proxy, Cache Components. [background]
- [Common mistakes with the Next.js App Router and how to fix them](https://vercel.com/blog/common-mistakes-with-the-next-js-app-router-and-how-to-fix-them), Vercel. 2024-01-08, updated 2026-12-15. Route Handlers, providers. [background]

## Official documentation: TypeScript

- [Enums (Handbook)](https://www.typescriptlang.org/docs/handbook/enums.html), TypeScript / Microsoft. updated 2026-12-17. Objects vs enums.
- [Utility Types (Handbook)](https://www.typescriptlang.org/docs/handbook/utility-types.html), TypeScript / Microsoft. updated 2026-12-17. `Record` lookup maps.
- [TypeScript 3.4 release notes](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-3-4.html), TypeScript / Microsoft. updated 2026-12-17. `as const`. [background]
- [TypeScript 4.9 release notes](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-9.html), TypeScript / Microsoft. updated 2026-12-17. `satisfies`.
- [TypeScript 5.8 release notes](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-8.html), TypeScript / Microsoft. updated 2026-12-17. `erasableSyntaxOnly`. [background]
- [Object Types (Handbook)](https://www.typescriptlang.org/docs/handbook/2/objects.html), TypeScript / Microsoft. Interface examples without an `I` prefix. Read by section.

## Official documentation: TanStack Query 5

- [Query Options](https://tanstack.com/query/latest/docs/framework/react/guides/query-options), TanStack. Co-locate key and function.
- [Advanced Server Rendering](https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr), TanStack. Server Components only prefetch; no Server Actions as `queryFn`.
- [Does TanStack Query replace Redux, MobX or other global state managers?](https://tanstack.com/query/latest/docs/framework/react/guides/does-this-replace-client-state), TanStack. Little global state remains.
- [Search Params Are State](https://tanstack.com/blog/search-params-are-state), TanStack blog. 2025-06-03. URL as typed state (vendor post).

## Official documentation: Libraries in the stack

- [Rendering translations](https://next-intl.dev/docs/usage/translations), next-intl. Message structure; read by section.
- [Request configuration](https://next-intl.dev/docs/usage/configuration), next-intl. Splitting message files. [background]
- [TypeScript augmentation](https://next-intl.dev/docs/workflows/typescript), next-intl. Typed message keys. [background]
- [How (not) to use translations outside of React components](https://next-intl.dev/blog/translations-outside-of-react-components), Jan Amann / next-intl. 2023-04-21. Translate at render.
- [Theme variables](https://tailwindcss.com/docs/theme), Tailwind CSS. Design tokens in `@theme`; read by section.
- [Styling with utility classes](https://tailwindcss.com/docs/styling-with-utility-classes), Tailwind CSS. Managing class duplication; read by section. [background]
- [Basic usage](https://zod.dev/basics), Zod. `z.infer`.
- [Codecs](https://zod.dev/codecs), Zod. Shared schema at network boundary. [background]
- [Next.js](https://env.t3.gg/docs/nextjs), T3 Env. Typed env module (T3 Env).
- [include](https://vitest.dev/config/include), Vitest. updated 2026-09-28. Default test globs. [background]
- [Setup](https://testing-library.com/docs/react-testing-library/setup/), Testing Library. `test-utils` file. [background]
- [Guiding Principles](https://testing-library.com/docs/guiding-principles), Testing Library. Test as used. [background]

## Forms

- [useForm](https://react-hook-form.com/docs/useform), React Hook Form. `resolver` connects Zod and other schema libraries; cannot be mixed with built-in validators. Read by section.
- [Get Started](https://react-hook-form.com/get-started), React Hook Form. Schema validation with Zod; `aria-invalid` and `role="alert"` on errors. Read by section.
- [React Hook Form Resolvers (README)](https://github.com/react-hook-form/resolvers), React Hook Form. `zodResolver`; Zod 3 and 4 support. Read by section.
- [input](https://react.dev/reference/react-dom/components/input), React team. Linking a label to its input with `htmlFor` and `useId`. Read by section.
- [form](https://react.dev/reference/react-dom/components/form), React team. `onSubmit` and the React 19 `action` prop. Read by section.
- [How to create forms with Server Actions (v15)](https://nextjs.org/docs/15/app/guides/forms), Vercel / Next.js. Forms with Server Actions; server validation with Zod. Read by section.
- [Client-side form validation](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms/Form_validation), MDN. Browser validation is for user experience; the server must always validate. Read by section.
- [User Notification (Forms Tutorial)](https://www.w3.org/WAI/tutorials/forms/notifications/), W3C WAI. Clear, accessible error messages. Read by section.
- [nextjs-app: create-discussion.ts and create-discussion.tsx](https://github.com/alan2207/bulletproof-react/blob/master/apps/nextjs-app/src/features/discussions/components/create-discussion.tsx), Alan Alickovic (bulletproof-react). Schema in the feature, form handling in the component. Read by section.

## Style guides

- [Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html), Google. updated 2026-10-21. Named exports, constant case, enums; read by section.
- [Airbnb JavaScript Style Guide](https://github.com/airbnb/javascript), Airbnb. updated 2026-02-21. Default exports, uppercase rule; read by section.
- [Airbnb React/JSX Style Guide](https://github.com/airbnb/javascript/blob/master/react/README.md), Airbnb. updated 2021-02-17. One component per file, PascalCase; class-era. [older]
- [Frontend style guide](https://github.com/grafana/grafana/blob/main/contribute/style-guides/frontend.md), Grafana Labs. updated 2024-11-25. `constants.ts`, topic file names.
- [JavaScript style guide](https://docs.gitlab.com/development/fe_guide/style/javascript/), GitLab. Primitive constants, named exports.
- [TypeScript](https://docs.gitlab.com/development/fe_guide/style/typescript/), GitLab. Interfaces, union types. [background]
- [Internationalization for GitLab](https://docs.gitlab.com/development/i18n/externalization/), GitLab. Strings near use; literal text in tests; read by section. [background]
- [Angular coding style guide](https://angular.dev/style-guide), Angular team. updated 2026-07-06. Avoid `helpers.ts` and `utils.ts`; tests beside code.
- [Package names](https://go.dev/blog/package-names), The Go team. 2015-02-04. Against util/common/misc. [seminal]
- [Redux Style Guide (docs source)](https://github.com/reduxjs/redux/blob/master/docs/style-guide/style-guide.md), Redux team. `features/` with one folder per feature. Read by section.
- [Coding guidelines](https://github.com/microsoft/TypeScript/wiki/Coding-guidelines), TypeScript team. No `I` prefix for interface names. Read by section.
- [C# identifier naming rules and conventions](https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/coding-style/identifier-names), Microsoft. C# interface names start with `I`; origin of the habit. Read by section.

## Feature-Sliced Design

- [Layers](https://feature-sliced.design/docs/reference/layers), Feature-Sliced Design. Layers, import rule, what belongs in shared.
- [Slices and segments](https://feature-sliced.design/docs/reference/slices-segments), Feature-Sliced Design. Slices; name segments by purpose; public API rule. [background]
- [Public API](https://feature-sliced.design/docs/reference/public-api), Feature-Sliced Design. Index-file rules, circular imports, `@x`.
- [Usage with Next.js](https://feature-sliced.design/docs/guides/tech/with-nextjs), Feature-Sliced Design. App Router mapping, `_app`/`_pages`, `index.server.ts`.
- [Usage with TanStack Query](https://feature-sliced.design/docs/guides/tech/with-react-query), Feature-Sliced Design. Factory placement; mutations apart. [background]
- [Handling API Requests](https://feature-sliced.design/docs/guides/examples/api-requests), Feature-Sliced Design. Central shared/api first.
- [Types](https://feature-sliced.design/docs/guides/examples/types), Feature-Sliced Design. Types, DTOs, enums, zod placement.
- [Cross-import](https://feature-sliced.design/docs/guides/issues/cross-imports), Feature-Sliced Design. Strategies for cross-feature dependencies.
- [Desegmentation](https://feature-sliced.design/docs/guides/issues/desegmented), Feature-Sliced Design. Against type folders and generic file names.
- [Excessive Entities](https://feature-sliced.design/docs/guides/issues/excessive-entities), Feature-Sliced Design. Thin clients need no entities layer.
- [Migration from v2.0 to v2.1](https://feature-sliced.design/docs/guides/migration/from-v2-0), Feature-Sliced Design. Pages-first model.
- [v2.1: Pages come first!](https://github.com/feature-sliced/documentation/releases/tag/v2.1), Feature-Sliced Design (illright). 2024-11-13. Why FSD changed its decomposition advice. [background]
- [Alternatives](https://feature-sliced.design/docs/about/alternatives), Feature-Sliced Design. FSD vs atomic design. [background]
- [langfuse/langfuse](https://github.com/langfuse/langfuse), Langfuse. One-line pages; features split into components, hooks, constants and functions. File listing and three pages read.
- [vercel/commerce](https://github.com/vercel/commerce), Vercel. `app/` with route files only. File listing only.
- [formbricks/formbricks](https://github.com/formbricks/formbricks), Formbricks. Counterexample with logic under `app/`. File listing only.
- [rufatalv/next-feature-based](https://github.com/rufatalv/next-feature-based), Rufat Aliyev. updated 2025-02-20. Template for source 221. File listing only.
- [calcom/cal.com (AGENTS.md)](https://github.com/calcom/cal.com/blob/main/AGENTS.md), Cal.com. Import from source files, not barrel files; features in their own package. Read by section. [background]
- [dubinc/dub](https://github.com/dubinc/dub), Dub. Few logic files under `app/`. File listing only. [background]
- [Folder Structure](https://nx.dev/docs/concepts/decisions/folder-structure), Nx. Group by business domain, not by technical type. Read by section.
- [Project Dependency Rules](https://nx.dev/docs/concepts/decisions/project-dependency-rules), Nx. `feature`, `data-access`, `ui` and `util` library types. Read by section.
- [Modules (docs source)](https://github.com/nestjs/docs.nestjs.com/blob/master/content/modules.md), NestJS. Feature module as a group of code for one application domain. Read by section.
- [Common modularization patterns](https://developer.android.com/topic/modularization/patterns), Android Developers (Google). Feature, data and core (common) modules. Read by section.
- [Now in Android: modularization learning journey](https://github.com/android/nowinandroid/blob/main/docs/ModularizationLearningJourney.md), Android team (Google). `core` and `feature` modules in a sample app. Read by section.

## Bulletproof React and other reference code

- [Project Structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md), Alan Alickovic (bulletproof-react). updated 2024-11-12. Feature folders, one-way flow, direct imports over barrels, central API exception.
- [Project Standards](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-standards.md), Alan Alickovic (bulletproof-react). updated 2024-07-20. Single `@/*` alias; kebab-case lint.
- [Components And Styling](https://github.com/alan2207/bulletproof-react/blob/master/docs/components-and-styling.md), Alan Alickovic (bulletproof-react). updated 2026-04-30. UI library, splitting smells.
- [API Layer](https://github.com/alan2207/bulletproof-react/blob/master/docs/api-layer.md), Alan Alickovic (bulletproof-react). Schema + fetcher + hook.
- [State Management](https://github.com/alan2207/bulletproof-react/blob/master/docs/state-management.md), Alan Alickovic (bulletproof-react). State categories.
- [Error Handling](https://github.com/alan2207/bulletproof-react/blob/master/docs/error-handling.md), Alan Alickovic (bulletproof-react). Several boundaries. [background]
- [Security](https://github.com/alan2207/bulletproof-react/blob/master/docs/security.md), Alan Alickovic (bulletproof-react). Client auth is UX.
- [nextjs-app sample (source tree and .eslintrc.cjs)](https://github.com/alan2207/bulletproof-react/tree/master/apps/nextjs-app), Alan Alickovic (bulletproof-react). updated 2024-12-07. Hybrid of route `_components` and `features/`; boundary lint config. Files read: source tree, `.eslintrc.cjs`, `discussion.tsx`, `ui/button/index.ts`, `features/auth/components`.
- [nextjs-app/src/config/env.ts](https://github.com/alan2207/bulletproof-react/blob/master/apps/nextjs-app/src/config/env.ts), Alan Alickovic (bulletproof-react). updated 2024-09-03. Validated env module.
- [nextjs-app/src/config/paths.ts](https://github.com/alan2207/bulletproof-react/blob/master/apps/nextjs-app/src/config/paths.ts), Alan Alickovic (bulletproof-react). updated 2024-10-30. Central route module.
- [nextjs-app/src/types/api.ts](https://github.com/alan2207/bulletproof-react/blob/master/apps/nextjs-app/src/types/api.ts), Alan Alickovic (bulletproof-react). updated 2024-09-03. API types synced with backend.
- [get-discussions.ts (source file)](https://github.com/alan2207/bulletproof-react/blob/master/apps/react-vite/src/features/discussions/api/get-discussions.ts), Alan Alickovic (bulletproof-react). Working query file. [background]
- [next-spa-patterns](https://github.com/nextjs/next-spa-patterns), Next.js team. updated 2026-10-14. Example file layout. [background]

## Atomic design

- [Atomic Design, Chapter 2: Atomic Design Methodology](https://atomicdesign.bradfrost.com/chapter-2/), Brad Frost. © 2016. Atomic design's actual scope. [seminal]
- [Atomic Design and Storybook](https://bradfrost.com/blog/post/atomic-design-and-storybook/), Brad Frost. 2022-01-21. Atomic levels as optional labels. [background]

## Expert articles: Structure, components and boundaries

- [Delightful React File/Directory Structure](https://www.joshwcomeau.com/react/file-structure/), Josh W. Comeau. 2022-03-15, updated 2025-12-03. Component folder layout; grouping by type; helpers versus utils.
- [React Folder Structure Best Practices [2026]](https://www.robinwieruch.de/react-folder-structure/), Robin Wieruch. 2025-01-08, updated 2026-05-05. Growth path, promotion rule, boundaries, folder vocabulary.
- [The Vertical Codebase](https://tkdodo.eu/blog/the-vertical-codebase), Dominik Dorfmeister (TkDodo). 2026-04-13. Verticals over type folders; explicit boundaries.
- [Please Stop Using Barrel Files](https://tkdodo.eu/blog/please-stop-using-barrel-files), Dominik Dorfmeister (TkDodo). 2024-07-26. Case against barrel files in app code.
- [Speeding up the JavaScript ecosystem - The barrel file debacle](https://marvinh.dev/blog/speeding-up-javascript-ecosystem-part-7/), Marvin Hagemeister. 2023-10-08. Barrel cost for tooling (mostly performance). [background]
- [How to Build Reusable Architecture for Large Next.js Applications](https://www.freecodecamp.org/news/reusable-architecture-for-large-nextjs-applications/), Abisoye Alli-Balogun, freeCodeCamp. 2026-04-03. Rule of proximity, features + index API.
- [Tao of React - Software design, architecture & best practices](https://alexkondov.com/tao-of-react/), Alex Kondov. 2021-01-18. Group by module, component folders, helper placement. [older]
- [Structuring React applications](https://www.jackfranklin.co.uk/blog/structuring-react-applications/), Jack Franklin. 2019-07-08. Flat folders, generic components, single `lib`. [older]
- [Scalable file structure for React and other projects](https://react-file-structure.surge.sh/), linked to Dan Abramov. "Move files around until it feels right". [background]
- [Colocation](https://kentcdodds.com/blog/colocation), Kent C. Dodds. 2019-06-17. Keep code near its use; cost of premature `utils/`. [seminal]
- [When to break up a component into multiple components](https://kentcdodds.com/blog/when-to-break-up-a-component-into-multiple-components), Kent C. Dodds. 2019-07-19. Split only on a real problem. [seminal]
- [React components composition: how to get it right](https://www.developerway.com/posts/components-composition-how-to-get-it-right), Nadia Makarevich, developerway.com. 2022-04-12. When to split components.
- [Component Composition is great btw](https://tkdodo.eu/blog/component-composition-is-great-btw), Dominik Dorfmeister (TkDodo). 2024-09-21. Layout + early returns. [background]
- [Building Type-Safe Compound Components](https://tkdodo.eu/blog/building-type-safe-compound-components), Dominik Dorfmeister (TkDodo). 2026-01-02. When compound components fit. [background]
- [Presentational and Container Components](https://medium.com/@dan_abramov/smart-and-dumb-components-7ca2f9a7c7d0), Dan Abramov. (read at <https://web.archive.org/web/20250114113822/https://medium.com/@dan_abramov/smart-and-dumb-components-7ca2f9a7c7d0>) 2015-03-23, note from 2019. Retraction of the mandatory split. [seminal]
- [Headless Component: a pattern for composing React UIs](https://martinfowler.com/articles/headless-component.html), Juntao Qiu, martinfowler.com. 2023-11-07. Logic without UI; its costs. [background]
- [Inversion of Control](https://kentcdodds.com/blog/inversion-of-control), Kent C. Dodds. 2019-11-18. Flexible APIs via composition. [seminal] [background]
- [Prop Drilling](https://kentcdodds.com/blog/prop-drilling), Kent C. Dodds. 2018-05-21. Causes and cures of drilling. [seminal] [background]
- [Проблемы структуры проектов при использовании Feature-Sliced Design (in Russian: problems of project structure with Feature-Sliced Design)](https://habr.com/ru/companies/T1Holding/articles/890652/), Sergey Sibara, T1 (Habr, Russian). 2025-03-18. FSD critique. [background]
- [Feature-Sliced Design Review](https://dev.to/algoorgoal/feature-sliced-design-review-22k0), Chan, dev.to. 2024-07-01. FSD pros and cons, Next.js barrels. [low authority] [background]
- [Mastering Feature-Sliced Design: Lessons from Real Projects](https://dev.to/arjunsanthosh/mastering-feature-sliced-design-lessons-from-real-projects-2ida), Arjun, dev.to. 2025-11-03. FSD over-slicing, project-size fit. [low authority] [background]
- [Feature-Driven Architecture with Next.js: A Better Way to Structure Your Application](https://dev.to/rufatalv/feature-driven-architecture-with-nextjs-a-better-way-to-structure-your-application-1lph), Rufat Aliyev. 2025-02-19. Components, hooks, services and types per feature.

## Expert articles: Abstraction and duplication

- [AHA Programming](https://kentcdodds.com/blog/aha-programming), Kent C. Dodds. 2020-06-22. Avoid hasty abstractions; DRY and WET compared. [seminal]
- [The Wrong Abstraction](https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction), Sandi Metz. 2016-01-20, modified 2024. Duplication is cheaper than the wrong abstraction; how to undo one. [seminal]
- [Goodbye, Clean Code](https://overreacted.io/goodbye-clean-code/), Dan Abramov. 2020-01-11. Cost of premature de-duplication. [seminal]
- [Don't make Clean Code harder to maintain, use the Rule of Three](https://understandlegacycode.com/blog/refactoring-rule-of-three/), Nicolas Carlo. Rule of three.
- [Rule of three (computer programming)](https://en.wikipedia.org/wiki/Rule_of_three_(computer_programming)), Wikipedia. updated 2026-11-20. Rule of three definition and origin. [secondary]
- [Beck Design Rules](https://martinfowler.com/bliki/BeckDesignRules.html), Martin Fowler. 2015-03-02. Counterpoint: remove duplication. [seminal]
- [Locality of Behaviour (LoB)](https://htmx.org/essays/locality-of-behaviour/), Carson Gross / htmx. 2020-05-29. Locality vs DRY and SoC. [seminal] [background]

## Expert articles: Constants, utilities and types

- [Better ways to name your utils module](https://www.moderndescartes.com/essays/noutils/), Brian Kihoon Lee. 2023-09-06. Case against utils; replacements. [background]
- [shared, util, core: Schroedinger's module names](https://oida.dev/schroedingers-architecture/), Stefan Baumgartner. 2021-03-15. Purpose-based module names. [background]
- [Stop SHOUTING = 'shouting'](https://swizec.com/blog/stop-shouting-shouting/), Swizec Teller. 2021-09-21. Unions over string constants. [background]
- [How To Organize Constants in a Dedicated Layer in JavaScript](https://semaphore.io/blog/constants-layer-javascript), Antonello Zanini / Semaphore. 2023-12-13. Pro central constants layer.
- [What I learned refactoring a codebase with a 7,558-line constants file](https://dev.to/raviraj_jariwala/what-i-learned-refactoring-a-codebase-with-a-7558-line-constants-file-2abg), Raviraj Jariwala. 2026-06-21. How global constants files grow. [low authority] [background]
- [Why I Don't Like Enums](https://www.totaltypescript.com/why-i-dont-like-typescript-enums), Matt Pocock / Total TypeScript. 2024-08-14. Enum drawbacks.
- [Where To Put Your Types in Application Code](https://www.totaltypescript.com/where-to-put-your-types-in-application-code), Matt Pocock / Total TypeScript. 2023-05-23. Type placement rules.

## Expert articles: Business logic and hooks

- [Presentation Domain Data Layering](https://martinfowler.com/bliki/PresentationDomainDataLayering.html), Martin Fowler. 2015-08-26. Three layers inside domain-oriented modules. [seminal]
- [Modularizing React Applications with Established UI Patterns](https://martinfowler.com/articles/modularizing-react-apps.html), Juntao Qiu (Thoughtworks), martinfowler.com. 2023-02-16. Layering in React, logic leaks, gateway, view versus non-view code.
- [Data Fetching Patterns in Single-Page Applications](https://martinfowler.com/articles/data-fetch-spa.html), Juntao Qiu, martinfowler.com. 2024-05-29. When in-component fetching is fine.
- [Clean Architecture on Frontend](https://bespoyasov.me/blog/clean-architecture-on-frontend/), Alex Bespoyasov. 2021-09-02. Domain definition; costs. [seminal]
- [Path To A Clean(er) React Architecture (Part 6) - Business Logic Separation](https://dev.to/jkettmann/path-to-a-cleaner-react-architecture-part-6-business-logic-separation-221g), Johannes Kettmann, DEV. 2024-06-21. Use case as plain function. [background]
- [Path To A Clean(er) React Architecture (Part 7) - Domain Logic](https://dev.to/jkettmann/path-to-a-cleaner-react-architecture-part-7-domain-logic-lg), Johannes Kettmann, DEV. 2024-07-05. Domain functions; pros and cons.
- [Custom React Hooks and When to Use Them](https://thoughtbot.com/blog/custom-react-hooks), thoughtbot. 2023-01-31. Extraction test.
- [useEncapsulation](https://kyleshevlin.com/use-encapsulation/), Kyle Shevlin. 2021-01-28. Pro single-use hooks.
- [Hiding implementation details with React hooks](https://www.jackfranklin.co.uk/blog/hiding-implementation-details-react-hooks/), Jack Franklin. 2019-05-28. Two-use rule for hooks. [older]
- [How to test custom React hooks](https://kentcdodds.com/blog/how-to-test-custom-react-hooks), Kent C. Dodds. 2020-03-22. Test one-off hooks via components. [seminal] [background]

## Expert articles: Data and state

- [Practical React Query](https://tkdodo.eu/blog/practical-react-query), Dominik Dorfmeister (TkDodo). 2020-11-16, updated 2023-10-21. Server vs client state; custom hooks. [seminal]
- [React Query Data Transformations](https://tkdodo.eu/blog/react-query-data-transformations), Dominik Dorfmeister (TkDodo). 2021-03-10, updated 2023-10-21. Where to transform data.
- [Effective React Query Keys](https://tkdodo.eu/blog/effective-react-query-keys), Dominik Dorfmeister (TkDodo). 2021-06-13, updated 2022-04-23. Query keys beside their queries; key factories. [seminal]
- [The Query Options API](https://tkdodo.eu/blog/the-query-options-api), Dominik Dorfmeister (TkDodo). 2024-01-17. Keep key and function together in `queryOptions`.
- [Creating Query Abstractions](https://tkdodo.eu/blog/creating-query-abstractions), Dominik Dorfmeister (TkDodo). 2026-02-23. queryOptions over custom hooks.
- [Mastering Mutations in React Query](https://tkdodo.eu/blog/mastering-mutations-in-react-query), Dominik Dorfmeister (TkDodo). 2021-10-09, updated 2023-10-21. Logic vs UI callbacks.
- [Automatic Query Invalidation after Mutations](https://tkdodo.eu/blog/automatic-query-invalidation-after-mutations), Dominik Dorfmeister (TkDodo). 2024-05-25, updated 2025-11-25. Central invalidation. [background]
- [React Query Error Handling](https://tkdodo.eu/blog/react-query-error-handling), Dominik Dorfmeister (TkDodo). 2021-09-10, updated 2023-10-21. Global callbacks, throwOnError.
- [Type-safe React Query](https://tkdodo.eu/blog/type-safe-react-query), Dominik Dorfmeister (TkDodo). 2023-01-07, updated 2023-10-21. zod in queryFn; return-only generics.
- [React Query and Forms](https://tkdodo.eu/blog/react-query-and-forms), Dominik Dorfmeister (TkDodo). 2022-04-10. Form exception; loader/form split.
- [React Query and React Context](https://tkdodo.eu/blog/react-query-and-react-context), Dominik Dorfmeister (TkDodo). 2023-07-22. Context as DI; not state syncing. [background]
- [You Might Not Need React Query](https://tkdodo.eu/blog/you-might-not-need-react-query), Dominik Dorfmeister (TkDodo). 2023-05-20. When Server Components suffice. [background]
- [React Query as a State Manager](https://tkdodo.eu/blog/react-query-as-a-state-manager), Dominik Dorfmeister (TkDodo). 2021-08-20. Query as an async state manager. [background]
- [Leveraging the Query Function Context](https://tkdodo.eu/blog/leveraging-the-query-function-context), Dominik Dorfmeister (TkDodo). 2021-10-26, updated 2023-01-03. Object query keys. [background]
- [Working with Zustand](https://tkdodo.eu/blog/working-with-zustand), Dominik Dorfmeister (TkDodo). 2022-11-20. Export hooks, not the store. [background]
- [Don't over useState](https://tkdodo.eu/blog/dont-over-use-state), Dominik Dorfmeister (TkDodo). 2020-08-29. Derived state. [seminal] [background]
- [Putting props to useState](https://tkdodo.eu/blog/putting-props-to-use-state), Dominik Dorfmeister (TkDodo). 2020-10-25. No prop-to-state syncing. [seminal] [background]
- [State Colocation will make your React app faster](https://kentcdodds.com/blog/state-colocation-will-make-your-react-app-faster), Kent C. Dodds. 2019-09-23. State placement flowchart. [seminal] [background]
- [Application State Management with React](https://kentcdodds.com/blog/application-state-management-with-react), Kent C. Dodds. 2020-07-21. Server cache vs UI state. [seminal]

## Tools and lint plugins

- [import/no-restricted-paths](https://github.com/import-js/eslint-plugin-import/blob/main/docs/rules/no-restricted-paths.md), eslint-plugin-import. updated 2025-03-27. Zone-based import bans.
- [import/no-cycle](https://github.com/import-js/eslint-plugin-import/blob/main/docs/rules/no-cycle.md), eslint-plugin-import. updated 2024-09-25. Cycle detection.
- [import/order](https://github.com/import-js/eslint-plugin-import/blob/main/docs/rules/order.md), eslint-plugin-import. updated 2024-12-31. Import groups. [background]
- [JS Boundaries: Overview](https://www.jsboundaries.dev/docs/overview/), eslint-plugin-boundaries. Element types and policies.
- [JS Boundaries: Rule dependencies](https://www.jsboundaries.dev/docs/rules/dependencies/), eslint-plugin-boundaries. Canonical current rule.
- [JS Boundaries: Rule entry-point](https://www.jsboundaries.dev/docs/rules/entry-point/), eslint-plugin-boundaries. Deprecated rule, migration target.
- [Prefer the use of queryOptions](https://tanstack.com/query/latest/docs/eslint/prefer-query-options), TanStack. Lint rule that rejects inline key and function pairs.
- [filename-case](https://github.com/sindresorhus/eslint-plugin-unicorn/blob/main/docs/rules/filename-case.md), eslint-plugin-unicorn. updated 2026-12-13. Kebab-case default.
- [no-magic-numbers](https://eslint.org/docs/latest/rules/no-magic-numbers), ESLint. Name special numbers. [background]
- [Dependency cruiser (README)](https://github.com/sverweij/dependency-cruiser), Sander Verweij. updated 2026-10-31. Graph validation in CI. [background]
- [Enforce Module Boundaries](https://nx.dev/docs/features/enforce-module-boundaries), Nx. Tag-based package boundaries. [background]
- [Steiger (README)](https://github.com/feature-sliced/steiger), Feature-Sliced Design. updated 2026-12-19. FSD linter and rule list. [background]
- [insignificant-slice (rule README)](https://github.com/feature-sliced/steiger/blob/master/packages/steiger-plugin-fsd/src/insignificant-slice/README.md), Feature-Sliced Design. Single-use slices should be merged. [background]
- [naming-convention](https://typescript-eslint.io/rules/naming-convention/), typescript-eslint. Example config that bans `I` on interface names; replaces the old `interface-name-prefix` rule. Read by section.
- [interface-name-prefix (v2.34, removed)](https://github.com/typescript-eslint/typescript-eslint/blob/v2.34.0/packages/eslint-plugin/docs/rules/interface-name-prefix.md), typescript-eslint. The old recommended rule; its default was never to use `I`. [seminal]. Read by section.

## Agent skills

- [React Composition Patterns (skill file)](https://github.com/vercel-labs/agent-skills/blob/main/skills/composition-patterns/SKILL.md), Vercel Labs. updated 2026-12-11. Composition rules; model for skill format.
- [Avoid Boolean Prop Proliferation (rule file)](https://github.com/vercel-labs/agent-skills/blob/main/skills/composition-patterns/rules/architecture-avoid-boolean-props.md), Vercel Labs. Variants over booleans.
- [agent-skills: react-best-practices v1.0.0](https://github.com/vercel-labs/agent-skills/tree/main/skills/react-best-practices), Vercel. updated 2026-12-11. Performance guide with a few structural rules. [background]
- [Introducing: React Best Practices](https://vercel.com/blog/introducing-react-best-practices), Vercel. 2026-01-14, updated 2026-02-09. Confirms performance scope. [background]
- [next-skills (moved)](https://github.com/vercel-labs/next-skills), Vercel. updated 2026-09-16. `next-best-practices` retired.
- [next.js/skills](https://github.com/vercel/next.js/tree/canary/skills), Vercel. No architecture skill among them; front matter only. [background]
- [Container/Presentational Pattern (skill file)](https://github.com/PatternsDev/skills/blob/main/react/presentational-container-pattern/SKILL.md), patterns.dev. Prefer hooks over containers.
- [frontend-large-feature-architecture (agent skill)](https://github.com/langfuse/langfuse/blob/main/.agents/skills/frontend-large-feature-architecture/SKILL.md), Langfuse. Split rendering from logic; view-only components. Main file read, not its references.

## Also used

- [Everyday Types (Handbook)](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html), TypeScript / Microsoft. `interface` versus `type`.
- [Manual installation](https://ui.shadcn.com/docs/installation/manual), shadcn/ui. `lib/utils.ts` as the default place for `cn()`.
- [Themes: editor semantic highlighting](https://code.visualstudio.com/docs/configure/themes), Visual Studio Code. Coloring interfaces and types differently. Considered, not adopted.
- [Semantic Highlight Guide](https://code.visualstudio.com/api/language-extensions/semantic-highlight-guide), Visual Studio Code. Token names for interface, type and enum.

## Repositories we only counted

Folder names, file names or interface names were counted by script. The code was not reviewed.

- [vercel/next.js](https://github.com/vercel/next.js)
- [facebook/react](https://github.com/facebook/react)
- [TanStack/query](https://github.com/TanStack/query)
- [react-hook-form/react-hook-form](https://github.com/react-hook-form/react-hook-form)
- [reduxjs/redux-toolkit](https://github.com/reduxjs/redux-toolkit)
- [shadcn-ui/ui](https://github.com/shadcn-ui/ui)
- [grafana/grafana](https://github.com/grafana/grafana)
- [angular/angular](https://github.com/angular/angular)
- [nestjs/nest](https://github.com/nestjs/nest)
- [microsoft/vscode](https://github.com/microsoft/vscode)
- [microsoft/fluentui](https://github.com/microsoft/fluentui)
- [makeplane/plane](https://github.com/makeplane/plane)
- [documenso/documenso](https://github.com/documenso/documenso)
- [lobehub/lobe-chat](https://github.com/lobehub/lobe-chat)
- [nextjs/saas-starter](https://github.com/nextjs/saas-starter)
- [feature-sliced/examples](https://github.com/feature-sliced/examples)
- [Klickbee/feature-driven-architecture](https://github.com/Klickbee/feature-driven-architecture)

## Writing skills

- [Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices), Anthropic. Size, structure, descriptions and testing.
