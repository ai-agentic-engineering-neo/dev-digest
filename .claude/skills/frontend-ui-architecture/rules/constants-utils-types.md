# Constants, utils, domain functions and types

All of these follow the same promotion ladder as components (see `placement.md`): they live next to
their single consumer and move to a shared place when a second consumer appears.

## Constants

| Constant | Where |
|---|---|
| Used by one component | Its file (top of the module, after the imports) or `<Name>/constants.ts` once there are several |
| Used by one route | `app/<route>/_lib/constants.ts` |
| A domain value used by ≥2 routes (severity order, run statuses) | `src/lib/<domain>.ts` next to the functions that use it |
| Global config (API base URL, feature flags, route paths) | the `src/lib/` module that owns it (`API_BASE` lives in `lib/api.ts`). Read each `process.env.NEXT_PUBLIC_*` in exactly one place and export the value |
| A value that already exists in a Zod contract | tie the local data to the contract **type**: `import type { Severity } from "@devdigest/shared"` + `satisfies Record<Severity, …>`, so `tsc` fails when the contract changes. Runtime imports (`Severity.options`) break `next build` today (see Types) |

- Use `as const` objects or arrays plus a derived type instead of `enum`. The TypeScript handbook
  says an `as const` object may be enough, and Matt Pocock advises against adding enums to a new
  codebase.
  ```ts
  export const SEVERITIES = ["CRITICAL", "WARNING", "SUGGESTION", "INFO"] as const;
  export type Severity = (typeof SEVERITIES)[number];
  ```
- Use `SCREAMING_SNAKE_CASE` for module-level constants only. Constants inside functions are
  `camelCase` (Google TS style guide).
- A duplicated domain constant is a promotion signal. If two folders each define their own
  severity order, the second copy is the moment to move it to `src/lib/<domain>.ts`.
- Magic numbers that encode a product rule (`LOW_CONFIDENCE_THRESHOLD = 0.65`) get a name and a
  one-line comment explaining the why.

## utils vs helpers vs lib vs domain

Each source gives these names a different meaning. This repo uses one meaning per name:

| Name | Meaning here | Example |
|---|---|---|
| `utils.ts` (colocated) | generic pure functions with **no domain nouns**, used by one component or route | `clamp`, `formatRelativeTime`, `groupBy` |
| `src/lib/<domain>.ts` | **domain logic**: pure functions and constants about one concept, shared across routes | `lib/github-urls.ts`, `lib/model-label.ts`, `lib/findings.ts` |
| `src/lib/<library>.ts` | a preconfigured third-party library or app singleton (Bulletproof's meaning of `lib`) | `lib/api.ts`, `lib/providers.tsx`, `lib/toast.tsx` |
| `helpers.ts` | **legacy name.** Don't create new ones; pick `utils.ts` or a domain module instead | — |

The domain-noun test: if a function's name contains a domain noun (`countBySeverity`,
`calculateRunCost`, `sortFindingsForPreview`), it is domain logic, not a utility. While one component
uses it, it can stay in that component's folder. Name the file after the domain (`findings.ts`), not
`utils.ts`. Once shared, it goes to `src/lib/<domain>.ts`.

Never create a global `src/utils/` or `src/helpers/` folder, or a `lib/utils.ts` grab bag. FSD,
Kettmann and Kent C. Dodds all describe how these become dumping grounds: they fill up with dead code
and with code that hides its domain.

## Types

- Data that crosses the API boundary: the Zod schema in `@devdigest/shared` is the source of truth.
  Import its inferred types (`import type { FindingRecord } from "@devdigest/shared"`). Don't
  redeclare the interface in the client.
- **Import `@devdigest/shared` with `import type` only.** The vendored contracts re-export with
  `.js` specifiers (`export * from './contracts/findings.js'`), which `next build` (webpack) can't
  resolve. A runtime import (a schema, `.options`, `.parse`) passes `tsc` and Vitest but fails the
  build. Every existing client import is type-only. Before using a schema at runtime, fix the
  resolution (e.g. `webpack.resolve.extensionAlias`) as its own task, and verify it with `next build`.
- A contract change means editing **both** copies of `vendor/shared` (the server's copy is
  canonical).
- Types only one component needs: declare them in that component file (props types live next to the
  component).
- View models that several routes share (shapes the client derives from contracts): put them in the
  domain module that produces them (`src/lib/<domain>.ts`). `src/lib/types.ts` holds only truly
  app-wide types.
- Raw response types for endpoints that aren't in the contracts stay in the server-state layer
  (`lib/hooks/<domain>.ts`), next to the query that fetches them. Don't let them leak into the UI
  as the UI's model.

## Validation at the boundary

"Parse, don't validate" (Alexis King): turn untrusted data into precise types once, at the edge,
before anything uses it.

- In this client, the edge is the `queryFn` or the fetch function. If a response must be trusted,
  parse it there. A parse failure then becomes a query error (TkDodo "Type-safe React Query"), not a
  crash deep inside a component. Until runtime imports of `@devdigest/shared` work (see Types), that
  means a local schema in the domain file, or narrowing by hand. Don't import the shared schema.
- Route params and search params are user input. Parse or narrow them in the page before passing
  them down.
- Forms should validate with the same Zod schema the API uses once runtime imports from
  `@devdigest/shared` build (see Types). Until then, keep form validation next to the form.
