# ADR 0002: Code organization for `client/`

- **Status:** Accepted
- **Date:** 2026-11-29
- **Scope:** `client/src` (Next.js 15 App Router studio). Not `server/` (see ADR 0001), `reviewer-core/`, `e2e/`.
- **Enforced by:** skill `.claude/skills/frontend-architecture/` (placement rules, examples, review checklist) and
  `client/src/lib/architecture.test.ts` (mechanical rules, part of `pnpm test`)
- **Sources:** `.claude/skills/frontend-architecture/README.md` (annotated list) and `references/tradeoffs.md` (where sources disagree)

## Context

`client/` already had working conventions (`client/CLAUDE.md`): thin `page.tsx`, route-private
`_components/<Name>/` folders, cross-route pieces in `src/components/`, one `fetch` wrapper (`lib/api.ts`) and data
hooks in `lib/hooks/`, the vendored design system `vendor/ui`. What was missing was everything *between* those
points. The gaps showed up in the code (at commit `a71708e`):

| Problem | Example | Why it hurts |
|---|---|---|
| Cross-route import | the PR list's `FindingsCell` imported `SEVERITY_LEVELS` from the child route's `[number]/_components/FindingsPanel/helpers` | one route's private folder becomes a hidden shared library; moving the child route breaks the parent |
| Mixed export styles | 4 components with `export default`, 18 `index.ts` re-exporting `X as default`, 4 `index.ts` with `export *` | a default import silently binds whatever the file exports; `export *` widens every import and hides cycles |
| Long relative chains across zones | about 50 imports like `../../../../../../../lib/hooks/reviews` in 30 files | breaks on every move; hides which zone a file depends on |
| No rule for helpers / utils / constants | the generic `react-best-practices` skill said "shared utilities go in `utils/`"; there is no `utils/` here | each agent invents its own dump folder |
| No automated check | — | the rules lived only in reviewers' heads |

Upcoming milestones (M2–M8) add screens under existing routes, and agents copy the nearest example.
So the conventions have to be written down and checked.

## Decision

Keep the App Router layout and make the zones and their dependency direction explicit:

```
app/<route>/page.tsx, _components/<Name>/   route = feature; private folders per route
components/<kebab-name>/                    UI shared by 2+ routes
lib/<topic>.ts, lib/api.ts, lib/hooks/      shared pure modules, providers, the only fetch, data hooks
vendor/ui, vendor/shared                    design system and Zod contracts; know nothing about the app
imports: app → components → lib → vendor (never backwards); a route imports only its own or ancestors' private folders
```

### D1. Routes are the features (not FSD layers, not a `features/` folder)

| Option | For | Against |
|---|---|---|
| **App Router routes + `_components` as feature folders; `components/` as the shared zone** (chosen) | already how the code is laid out; Next.js colocation is safe by default; matches bulletproof-react's shared → features → app flow | "feature" = route, so a feature spanning routes must be promoted to `components/` or `lib/` |
| Feature-Sliced Design | strict layers, a linter (Steiger), well documented | needs renames to fit App Router (`_app`, `_pages`, re-exporting `page.tsx`); 6 layers is heavy for this size |
| bulletproof-react `src/features/<f>/` | explicit feature boundaries | duplicates the route tree; every page becomes a thin re-export |
| Group by function (Josh Comeau: `components/`, `hooks/`, `helpers/`) | simple | categories blur as the product grows (Comeau's own caveat) |

### D2. Promote on the second consumer, to the nearest common ancestor

Code lives next to its only consumer. When a second consumer appears, it moves to the nearest place that serves
both: the parent route's `_components`, then `components/` or `lib/`, and only domain-free primitives go to
`vendor/ui`. There is no re-export shim at the old place. Sources agree on this (Kent C. Dodds' colocation,
Robin Wieruch, bulletproof-react, the React FAQ). The `SEVERITY_LEVELS` case above was fixed this way: it is now
in `lib/severity.ts`.

### D3. Helpers vs utils: classify by domain knowledge, place by topic

| Option | For | Against |
|---|---|---|
| Separate `helpers/` (project-specific) and `utils/` (generic) folders (Comeau, Wieruch) | clear definitions | both folders grow into dumps (Sova, FSD) |
| Ban both names, use named libraries (FSD, Sova) | the module name says what is inside | no word for "a domain function next to its component" |
| **Hybrid** (chosen) | `helpers.ts` is allowed only inside a component folder (scope is obvious); shared code goes into topic modules `lib/format.ts`, `lib/severity.ts`, `lib/github-urls.ts`; no top-level `utils/`, `helpers/`, `common/` | needs judgment on naming |

Definitions used in review: a **helper** is pure and knows the product domain; a **util** is pure and portable;
a **lib module** wraps a library or platform (API client, providers, i18n).

### D4. Business logic: pure functions + hooks over the HTTP API, no Server Actions

The backend is a separate Fastify API, which is Next.js's "HTTP APIs" data approach. Next.js advises against mixing it
with a Data Access Layer or Server Actions. Layering in the client (Juntao Qiu's view / view-model / domain / gateway):

- the component renders;
- a component-local hook is the view-model;
- pure helpers hold domain rules and are unit-tested;
- `lib/hooks/<domain>.ts` over `apiFetch` is the only door to the network.

Server data stays in TanStack Query and is not copied into state or context. Authoritative business rules belong in
`server/` (ADR 0001).

### D5. Named exports, narrow index files

| Option | For | Against |
|---|---|---|
| No barrels at all (bulletproof-react, TkDodo, Marvin Hagemeister) | fastest dev and tests; no cycles | every import names an internal file; churn across the whole client |
| Barrels everywhere (Comeau) | short imports | `export *` pulls module graphs, hides cycles; a value import through the `@devdigest/shared` barrel already broke the Next build once (`client/insights.md`) |
| **Narrow `index.ts` per component folder with named re-exports; no `export *`; no default exports outside framework files** (chosen) | explicit public surface per folder (FSD's public API idea) with no graph blow-up | one extra file per folder |

One pre-existing aggregating barrel stays: `lib/hooks/index.ts`. Rewriting it is out of scope, and new code
should import `@/lib/hooks/<domain>` directly.

### D6. Enforcement: a dependency-free Vitest test, not ESLint or dependency-cruiser

| Option | For | Against |
|---|---|---|
| **`src/lib/architecture.test.ts`** (chosen) | zero new dependencies (client has no ESLint today); runs in `pnpm test` and the existing `client` CI job; same pattern as the existing `shared-imports.test.ts` guard; failure lists `file → import` | regex-based: it reads import statements, not a real module graph |
| dependency-cruiser (as in `server/`) | real graph, rich rules | new devDependency and lockfile change; one more config to maintain |
| ESLint + `import/no-restricted-paths` | in-editor feedback | ESLint is not set up in `client/` at all; a large first step |

The test checks six rules: import direction between zones, `vendor/` never importing app code, no cross-route
imports, `@/` alias across folders, no `export *` in index files (except `lib/hooks/index.ts`), and no default exports
outside Next.js special files and `i18n/request.ts`. We checked that it catches violations: temporary probe files
breaking each of the five testable rules failed the matching test.

## Consequences

- **Positive:** one answer to "where does this go" for agents and reviewers. The mechanical rules fail in CI, not in
  review. Moves are safe because imports go through `@/`. The skill can say "run the test" instead of listing deviations.
- **Negative:** promotion means touching more files (move code and its test, update imports, delete the old copy).
  The regex test can miss exotic import forms (`require`, template-string dynamic imports). Neither is used in `client/`.
- **Done with this ADR:** `SEVERITY_LEVELS` → `lib/severity.ts`; default exports and `X as default` re-exports
  removed (4 components, 18 index files); `export *` replaced with named re-exports in `components/app-shell`,
  `page-shell`, `showcase`; 30 files switched from `../` chains to `@/`. `pnpm typecheck` and `pnpm test` are green.
- **Not done:** `lib/hooks/index.ts` keeps `export *` (allow-listed). Styling conventions (`styles.ts` vs Tailwind)
  are outside this ADR.

## Validation

The skill was evaluated on three tasks against this codebase, each run with and without the skill: a new filter
component on the PR list, promoting a formatter used by two routes, and reviewing a patch with planted structure
problems. Results: `.claude/skills/frontend-architecture/evals/RESULTS.md`.

## References

Full annotated list: `.claude/skills/frontend-architecture/README.md` → Sources. Key ones:
- Next.js, [Project Structure](https://nextjs.org/docs/app/getting-started/project-structure) and [Data Security](https://nextjs.org/docs/app/guides/data-security)
- Kent C. Dodds, [Colocation](https://kentcdodds.com/blog/colocation)
- [Feature-Sliced Design](https://feature-sliced.design/docs/get-started/overview), [Public API](https://feature-sliced.design/docs/reference/public-api)
- Alan Alickovic, [bulletproof-react: project structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md)
- Josh W. Comeau, [Delightful React File/Directory Structure](https://www.joshwcomeau.com/react/file-structure/)
- Juntao Qiu, [Modularizing React Applications with Established UI Patterns](https://martinfowler.com/articles/modularizing-react-apps.html)
- TkDodo, [Please Stop Using Barrel Files](https://tkdodo.eu/blog/please-stop-using-barrel-files)
- Sergey Sova, [Why utils & helpers is a dump](https://dev.to/sergeysova/why-utils-helpers-is-a-dump-45fo)
