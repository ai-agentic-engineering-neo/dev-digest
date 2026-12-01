# React & Next.js Code Structure — References

All sources used to build this skill, organized by topic. Each source is tagged:
- **(current)** — published or substantially updated in 2024–2026, trusted as-is
- **(stale-flag)** — still cited widely but predates App Router stability / modern feature-based consensus; use for principle, not for specifics
- **(superseded)** — historically influential but the author or community now explicitly recommends against it

---

## 1. Folder Structure — Feature-Based, FSD, Screaming Architecture

- **Bulletproof React — Project Structure** (current)
  https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md
  *Alan Alickovic · updated 2024–2026 · reference implementation for Vite SPA and Next.js App Router. Codifies `features/`, one-way flow `shared → features → app`, ESLint `import/no-restricted-paths` enforcement, no barrels.*

- **React Folder Structure Best Practices [2026]** (current)
  https://www.robinwieruch.de/react-folder-structure/
  *Robin Wieruch · updated May 2026 · five-step evolution from single file to feature folders to domain splits.*

- **Screaming Architecture — Evolution of a React Folder Structure** (current)
  https://dev.to/profydev/screaming-architecture-evolution-of-a-react-folder-structure-4g25
  *Johannes Kettmann · why folders should name business domains, not framework types.*

- **React Project Structure for Scale** (current)
  https://www.developerway.com/posts/react-project-structure
  *Nadia Makarevich · feature-as-package in a monorepo, three-layer model, strict sibling-import ban.*

- **Feature-Sliced Design — Official Methodology** (current)
  https://feature-sliced.design/
  *FSD community · formal layered methodology with enforceable import rules. Used by ~23% of React teams per 2024 State of Frontend.*

- **Legacy React docs — File Structure FAQ** (superseded)
  https://legacy.reactjs.org/docs/faq-structure.html
  *Removed deliberately from current react.dev. Keep as historical baseline; modern consensus has moved beyond "don't overthink."*

- **Atomic Design in 2025: From Rigid Theory to Flexible Practice** (current)
  https://medium.com/design-bootcamp/atomic-design-in-2025-from-rigid-theory-to-flexible-practice-91f7113b9274
  *Brad Frost's atoms/molecules/organisms survive as a mental model for design systems, not as app folders.*

---

## 2. Colocation Principle

- **Colocation** (current — foundational)
  https://kentcdodds.com/blog/colocation
  *Kent C. Dodds · the essay every modern folder-structure article cites. "Out of sight, out of mind" is the canonical argument against top-level `utils/`.*

- **State Colocation will make your React app faster** (current)
  https://kentcdodds.com/blog/state-colocation-will-make-your-react-app-faster
  *Dodds · companion piece showing colocation is a perf concern as much as an organization one.*

- **The 'Constants' file is an anti-pattern, so is the 'Interface' folder** (current)
  https://www.hacklewayne.com/the-constants-file-is-an-anti-pattern-so-is-the-interface-folder-placement-by-functionality-not-technical-concerns
  *Hackle Wayne · group by functionality, not by technical concern.*

---

## 3. Component Organization — Containers, Compound, Presentational

- **Presentational and Container Components** (superseded)
  https://medium.com/@dan_abramov/smart-and-dumb-components-7ca2f9a7c7d0
  *Dan Abramov · 2019 update at top: "I don't recommend this anymore — hooks replaced the need." Cite as historical context only.*

- **Goodbye presentational and container components?** (current)
  https://www.samdawson.dev/article/container-components/
  *Sam Dawson · modern follow-up: the container role is now a custom hook.*

- **RSC and the Echo of Presentational and Container Components** (current)
  https://dev.to/fibonacid/rsc-and-the-echo-of-presentational-and-container-components-33i
  *Server components = containers; client components = presentational. The structural pattern re-emerges with RSC.*

- **How to Use the Compound Components Pattern in React** (current)
  https://www.freecodecamp.org/news/compound-components-pattern-in-react/
  *Canonical primer. Real-world examples: Radix UI, Headless UI, shadcn/ui, Base UI.*

- **Radix vs Base UI (2026)** (current)
  https://www.shadcndeck.com/blog/radix-vs-base-ui
  *Base UI shipped v1.0 Dec 11, 2025. Both use compound components. shadcn CLI supports both.*

---

## 4. Business Logic Placement

- **Application State Management with React** (current)
  https://kentcdodds.com/blog/application-state-management-with-react
  *Dodds · colocate state, use Context for DI, use React Query for server state, use Zustand/Redux only for truly global client state.*

- **Path To A Clean(er) React Architecture — Business Logic Separation** (current)
  https://profy.dev/article/react-architecture-business-logic-and-dependency-injection
  *Johannes Kettmann · service-layer + DI model. Domain logic in plain functions, hooks adapt for React.*

- **Clean React Architecture: Separating Logic from Presentation with Custom Hooks and React Query** (current)
  https://medium.com/@echilaka/clean-react-architecture-separating-logic-from-presentation-with-custom-hooks-and-react-query-1904e9cc1eb0
  *Pragmatic modern version: `api/` for React Query, `hooks/` for orchestration, dumb components.*

---

## 5. Constants, Types, File Internals

- **The anatomy of React component files** (stale-flag)
  https://andreipfeiffer.dev/blog/2021/react-components-anatomy
  *Andrei Pfeiffer · 2021. Still the best in-file ordering reference (imports → constants → helpers → types → component → exports). Verify specifics against React 19 and RSC.*

- **How Should I Organize My Types as a React Developer?** (current)
  https://www.wisp.blog/blog/how-should-i-organize-my-types-as-a-react-developer
  *2025 convention: colocate prop types, shared types only in `src/types/` when genuinely cross-feature.*

---

## 6. Naming Conventions

- **My React file/folder structure 2025 changes** (current)
  https://www.codemzy.com/blog/react-file-structure
  *Codemzy · practical migration from PascalCase to kebab-case filenames. Cross-platform filesystem safety is the main driver.*

- **Naming Best Practices for React Components and Functions: 2026 Edition** (current)
  https://copyprogramming.com/howto/what-is-the-disadvantages-of-naming-react-component-files-with-hyphen-delimited-names
  *Trade-off discussion. 42% of React devs still prefer PascalCase for components per 2025 survey cited.*

- **React + TypeScript Style Guide** (current)
  https://react-typescript-style-guide.com/
  *Modern consolidated conventions for filenames, imports, type exports.*

- **Airbnb React/JSX Style Guide** (stale-flag — for structure only)
  https://github.com/airbnb/javascript/blob/master/react/README.md
  *Canonical for in-file JSX conventions. Not authoritative on folder structure in the feature-based era.*

---

## 7. Barrel Files

- **Please Stop Using Barrel Files** (current — primary reference)
  https://tkdodo.eu/blog/please-stop-using-barrel-files
  *Dominik Dorfmeister (TkDodo), TanStack Query maintainer. Measured case: 11k → 3.5k modules (-68%). Vite dev-startup went from 5-10s to fast.*

- **Barrel Files: Why index.ts Re-Exports Hurt Tree Shaking, Next.js Dev Memory, and tsc (2026)** (current)
  https://reactuse.com/blog/barrel-files-tree-shaking/
  *Single-hook import pulled 552 KB → 64 KB after flattening a barrel.*

- **Why I Prefer Barrel Files in 2026** (current — counterpoint)
  https://codecompose.com/articles/why-i-prefer-barrel-files-in-2026/
  *Nuanced pro-barrel view: small cohesive barrels at folder boundaries are fine.*

---

## 8. Imports & Path Aliases

- **`eslint-plugin-import` — `import/order` rule** (current)
  https://github.com/import-js/eslint-plugin-import/blob/main/docs/rules/order.md
  *Canonical ordering: builtin → external → internal → parent → sibling → index.*

- **`@trivago/prettier-plugin-sort-imports`** (current)
  https://github.com/trivago/prettier-plugin-sort-imports
  *Automated alternative to ESLint ordering.*

- **TypeScript tsconfig paths** (current)
  https://www.typescriptlang.org/tsconfig/#paths
  *Official docs on `baseUrl` + `paths` for `@/features/*` aliases.*

- **`eslint-plugin-boundaries`** (current)
  https://github.com/javierbrea/eslint-plugin-boundaries
  *Declarative layer/element rules — well-suited for FSD enforcement.*

---

## 9. Testing File Placement

- **Common Mistakes with React Testing Library** (current)
  https://kentcdodds.com/blog/common-mistakes-with-react-testing-library
  *Reaffirms colocation as the default.*

- **Infinum Frontend Handbook — Testing Best Practices** (current)
  https://infinum.com/handbook/frontend/react/testing/best-practices
  *Team-style-guide stance: colocate `.test.tsx`. `__tests__/` only in legacy codebases.*

- **Colocation of Tests: A Cross-Language Perspective** (current)
  https://itsmariodias.medium.com/colocation-of-tests-a-cross-language-perspective-982e75c872d8
  *Colocation encourages test updates because developers see the test when editing the code.*

---

## 10. Styling Organization

- **Tailwind CSS official docs — Styling with utility classes** (current)
  https://tailwindcss.com/docs/styling-with-utility-classes
  *Official position: compose with components (JSX), not `@apply`. v4 moves config to CSS.*

- **Component Abstraction: Writing Reusable UI with Tailwind + React** (current)
  https://tryhoverify.com/blog/component-abstraction-writing-reusable-ui-with-tailwind-react/
  *`clsx` + `tailwind-merge` + `class-variance-authority` for variant management.*

- **shadcn/ui — components.json docs** (current)
  https://ui.shadcn.com/docs/components-json
  *De facto standard for `components/ui/` organization in 2024–2026.*

---

## 11. Next.js — `app/` vs `src/app/`, Thin Routing Layer

- **Next.js — Project structure and organization** (current — official)
  https://nextjs.org/docs/app/getting-started/project-structure
  *Next.js is unopinionated. Documents `src/` as optional convention. Shows three organization strategies without endorsing one.*

- **Next.js 15 release notes** (current — official)
  https://nextjs.org/blog/next-15
  *Confirms `src/` is first-class. Workspace packages auto-transpiled — no `transpilePackages` needed.*

- **Create T3 App — Folder Structure** (current)
  https://create.t3.gg/en/folder-structure
  *Theo + t3-oss · uses `src/`, `src/lib/`, `src/utils/`, typed env via `@t3-oss/env-nextjs`.*

- **Bulletproof React — Next.js variant** (current)
  https://github.com/alan2207/bulletproof-react/tree/master/apps/nextjs-app
  *Canonical feature-folder spec for App Router. Keeps `app/` thin and feature code in `src/features/`.*

---

## 12. Next.js — Private Folders, Route Groups, Server/Client Placement

- **Next.js — Route Groups docs** (current — official)
  https://nextjs.org/docs/app/building-your-application/routing/route-groups
  *Parentheses opt the segment out of the URL — for layouts and sections, not code grouping.*

- **Next.js — Private folders in project organization** (current — official)
  https://nextjs.org/docs/app/getting-started/project-structure#private-folders
  *Underscore prefix opts the folder out of routing. For single-route implementation details.*

- **Server and Client Components** (current — official)
  https://nextjs.org/docs/app/getting-started/server-and-client-components
  *`'use client'` directive is the boundary — no folder split needed.*

- **When to use Server vs Client Components** (current)
  https://leerob.com/
  *Lee Robinson (Vercel VP DevRel) · mental model for the boundary.*

- **The Mental Model for React Server Components** (current)
  Jack Herrington · YouTube and blog posts throughout 2024.
  *"Server shells with client islands" framing. Advocates against `.server.tsx`/`.client.tsx` suffixes.*

- **Making Sense of React Server Components** (current)
  https://www.joshwcomeau.com/react/server-components/
  *Josh Comeau · plain-English mental model for what crosses the boundary.*

- **Taxonomy (shadcn)** (stale-flag)
  https://github.com/shadcn-ui/taxonomy
  *shadcn · reference Next.js app. No meaningful structural update since 2023. Widely cited but treat as inspiration, not current gospel.*

---

## 13. Next.js — Route Handlers & Server Actions

- **Next.js — Route Handlers** (current — official)
  https://nextjs.org/docs/app/building-your-application/routing/route-handlers

- **Next.js — Server Actions and Mutations** (current — official)
  https://nextjs.org/docs/app/building-your-application/data-fetching/server-actions-and-mutations

- **You Might Not Need an API Route** (current)
  https://leerob.com/n/no-api
  *Lee Robinson · when Server Actions replace `app/api/*`.*

---

## 14. Next.js — `lib/` vs `utils/`

- **shadcn/ui — Installation docs** (current)
  https://ui.shadcn.com/docs/installation
  *Places `cn` in `lib/utils.ts`. The single biggest source of `lib/` vs `utils/` confusion — adopt or redirect intentionally.*

---

## 15. Next.js — Middleware / Proxy

- **Next.js — Middleware** (current — official)
  https://nextjs.org/docs/app/building-your-application/routing/middleware
  *Single root file, cannot be split natively. Compose internally.*

- **Next.js 16 release notes — `middleware.ts` → `proxy.ts` rename** (current — verify version)
  https://nextjs.org/blog
  *Migration codemod: `npx @next/codemod@latest upgrade`.*

---

## 16. Monorepo Patterns

- **Turborepo Handbook** (current)
  https://turbo.build/repo/docs
  *Vercel's monorepo tooling. pnpm workspaces + Turborepo is the 2025 default stack.*

- **`vercel/turbo` examples** (current)
  https://github.com/vercel/turbo/tree/main/examples
  *Canonical layouts for `apps/*` + `packages/{ui,db,config}`.*

- **Building a Design System with Turborepo** (stale-flag)
  https://leerob.com/
  *Lee Robinson · 2023–2024. Still-valid high-level guidance; verify specifics against Next.js 15 auto-transpile behavior.*

---

## Consensus / Contested Summary

| Topic | Strong 2025–26 consensus | Contested |
|---|---|---|
| Folder layout | Feature-based > type-based | Formality: Bulletproof (informal) vs FSD (strict) |
| Colocation | Default to colocate; extract only when a 2nd consumer needs it | When to extract (2 users vs "when it hurts") |
| Barrels | Avoid in app code | Small cohesive barrels at folder boundary |
| Filenames | kebab-case files (shadcn, Bulletproof) | PascalCase (Airbnb, older projects) |
| Container/presentational | Superseded by hooks | Pattern re-emerges structurally with RSC |
| Tests | Colocated `.test.tsx` | `__tests__/` acceptable in legacy codebases |
| Styling | Colocated Tailwind + `cva` | `@apply` discouraged; CSS Modules still valid |
| Next.js `src/` | Use `src/` for non-trivial apps | `app/` at root for demos/learning |
| Next.js app | Thin routing layer + features outside | Taxonomy-style deep `_components/` colocation |
| Server Actions | Feature-level `actions/` folder | Colocated `actions.ts` for small single-use actions |
| `lib/` vs `utils/` | lib = integrations, utils = pure helpers | shadcn's `lib/utils.ts` collapses the split |
| Monorepo | Turborepo + pnpm when ≥ 2 deployables | Single-app monorepo is overhead |
