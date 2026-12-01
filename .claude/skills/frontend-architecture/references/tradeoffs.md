# Tradeoffs: where sources disagree and what this repo picks

Read this when someone challenges a rule, or when you work outside `client/` and need the general
picture. Source tags refer to [../README.md](../README.md).

## Group by feature or by function?
- **By feature/domain:** FSD (layers, then slices by domain, then segments) and bulletproof-react
  (`features/<f>/` with its own `api`, `components`, `hooks`, …).
  Pros: a feature is deletable and its edges are explicit.
  Cons: you need to define what a "feature" is, and FSD needs renames to fit App Router
  (`_app`, `_pages`, re-exporting `page.tsx` files).
- **By function:** Josh Comeau (`components/`, `hooks/`, `helpers/`, `utils.ts`, `constants.ts`).
  Pros: simple and predictable. Cons: as Comeau himself admits, categories blur as the product grows.
- **Unopinionated:** Next.js (three strategies, "be consistent") and the React FAQ ("don't spend more than five minutes").
- **This repo:** routes are the features. App Router's `_components` gives each route a private
  feature folder, `src/components` is the shared zone, and `vendor/ui` is the design system.
  That is bulletproof-react's shared → features → app flow, mapped onto App Router.
  Full FSD isn't worth the renames at this size.

## Barrel files
- **Against:** bulletproof-react (tree-shaking), TkDodo (cycles, 11k → 3.5k modules after removal),
  Marvin Hagemeister ("get rid of all barrel files"), Vercel (`optimizePackageImports` exists because barrels are slow).
- **For, with limits:** Josh Comeau (cheap in apps, cleaner imports), FSD (an `index` as a slice's public API,
  but no `export *`, and not on every segment), Airbnb (`index.jsx` as a folder root).
- **This repo:** narrow, explicit `index.ts` per component folder. No `export *` in new files.
  No new aggregating barrels. Never self-import through `index`.

## utils vs helpers
- **Split by domain knowledge:** Josh Comeau and Robin Wieruch. A helper is project-specific,
  a util is generic and portable.
- **Avoid both names:** FSD ("describe the purpose, not the essence"), Sergey Sova ("utils & helpers is a dump").
  Use named libraries like `lib/datetime`.
- **bulletproof-react:** has `utils/` (generic functions) and `lib/` (preconfigured libraries), but no "helpers".
- **This repo:** uses Comeau's definitions to *classify* a function, and FSD's naming to *place* it.
  `helpers.ts` is allowed only inside a component folder. Shared code goes to topic modules in `lib/`.

## How much "domain layer"?
- Juntao Qiu (martinfowler.com) extracts domain classes and strategies. FSD has a `model` segment.
  bulletproof-react and Comeau make do with hooks plus helpers.
- **This repo:** pure functions, no classes, unless polymorphism clearly pays off. Authoritative rules
  belong in `server/`. The client keeps presentation rules only.

## Server Actions / RSC data loading vs client hooks
- Next.js data-security guide: a Data Access Layer plus thin Server Actions *when Next owns the data*,
  or HTTP APIs when a separate backend exists. Don't mix the two.
- Dan Abramov ("The Two Reacts", "Impossible Components"): server components load their own data.
- **This repo:** separate Fastify backend, so TanStack Query hooks over `apiFetch`. No Server Actions.

## File name casing
- PascalCase components: Airbnb, Comeau. kebab-case everywhere: bulletproof-react, Kettmann, TkDodo
  (enforced by `unicorn/filename-case`).
- **This repo:** PascalCase component files and folders, kebab-case shared folders in `src/components`
  and `lib/` topic modules, `useX.ts` hooks. The point is consistency, so keep what exists.

## Container / presentational
- Dan Abramov 2015 proposed it, and his 2019 update retracts it as a rule. Hooks took over that job.
- **This repo:** split by concern (hook / pure helper / view), not by component role.
