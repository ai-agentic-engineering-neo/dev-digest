# frontend-ui-architecture

**Version 1.0.0** · updated 2026-11-29 · scope: DevDigest `client/` only

Agent skill that decides where code goes in the DevDigest web client and what it may import: thin routes,
route-owned `_components/<Name>/` folders, shared components, the `@devdigest/ui` design system, constants,
helpers, data hooks and query keys, business logic, styles, strings and import boundaries.

It is deliberately narrow. Performance, hook correctness and Next.js API details live in
[react-best-practices](../react-best-practices/SKILL.md) and [next-best-practices](../next-best-practices/SKILL.md);
this skill links to them instead of repeating them.

## Files

| File | For | Content |
|---|---|---|
| [SKILL.md](SKILL.md) | Agent | Layers, placement table, component anatomy, splitting, business logic, data layer, import rules, promotion rule, known deviations, review checklist |
| [examples.md](examples.md) | Agent | Templates: thin page + view, query key factory, logic out of JSX, promoting a component, constant placement |
| [references.uk.md](references.uk.md) | People | Original research notes in Ukrainian (question map Q1–Q8, early findings) |
| `evals/` | Maintainers | Test prompts used to check the skill |

## Versioning

The version lives in `SKILL.md` frontmatter (`metadata.version`) and in this file. Use semver:

- **patch**: wording, typos, a new example, a source link.
- **minor**: a new rule or placement row that does not contradict existing ones.
- **major**: a rule changes or is removed, so existing code or reviews would be judged differently.

Bump both places and add a changelog line in the same commit.

## Changelog

- **1.0.0** (2026-11-29): first version. Codifies the existing `client/` conventions and adds best practice for
  new code: query key factory per domain, no new `export *` barrels, `@/` alias outside the component folder,
  thin `page.tsx` without `"use client"`. Lists current deviations without requiring refactors.

## Decisions taken for this version

| Question | Decision | Why |
|---|---|---|
| Generic or DevDigest-only? | DevDigest-only | Team choice: precise rules beat portable ones here. |
| Full Feature-Sliced Design? | No; feature-first colocation in the existing `app/` + `_components` layout | Matches the current client; FSD layers would mean a rewrite. FSD ideas kept: one-way imports, public API per unit. |
| Barrel files | Only the one-line component `index.ts` forwarder; no new `export *` directory barrels | TkDodo and FSD warn against wildcard barrels; Comeau and Wieruch accept per-component forwarders. |
| `utils` vs `helpers` vs `lib` | `helpers.ts` inside a component or route; `lib/<topic>.ts` across routes; no `utils.ts` | Matches the code; topic names say what is inside (Comeau and Wieruch: helpers are project-specific). |
| Query keys | Factory per domain for new code; migrate a whole key prefix at once | TkDodo "Effective React Query Keys"; mixed shapes break invalidation. |
| Existing deviations | Documented, not auto-fixed | Refactors only when a task asks. |

## Sources

Status: **read** = full page read during research (2026-11-29); **partial** = page read but truncated or only
part relevant; **search** = known only from search results, not read in full; **unavailable** = could not be fetched.
"Used in" names the SKILL.md section the source supports.

### Official documentation

| Source | Used in | Status |
|---|---|---|
| [Next.js: Project structure and organization](https://nextjs.org/docs/app/getting-started/project-structure) | Layers, Next.js in this client | read |
| [Next.js: Colocation / private folders](https://nextjs.org/docs/app/building-your-application/routing/colocation) | Layers | search (covered by the page above) |
| [Next.js: Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) | Next.js in this client | read |
| [Next.js: Server and client boundary](https://nextjs.org/docs/app/guides/server-and-client-boundary) | Next.js in this client | search |
| [Next.js: Data security (Data Access Layer, DTOs, `server-only`)](https://nextjs.org/docs/app/guides/data-security) | Next.js in this client (why it does not apply) | read |
| [Next.js: Mutating data](https://nextjs.org/docs/app/getting-started/mutating-data) | Next.js in this client (why it does not apply) | read |
| [Next.js: Server Actions guide](https://nextjs.org/docs/app/guides/server-actions) | — | search |
| [Next.js: TanStack Query guide](https://nextjs.org/docs/app/guides/client-side-data-fetching/tanstack-query) | Data layer | search |
| [react.dev: Thinking in React](https://react.dev/learn/thinking-in-react) | Splitting components, Data layer | read |
| [react.dev: Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks) | Splitting components, Business logic | read |
| [react.dev: Keeping Components Pure](https://react.dev/learn/keeping-components-pure) | Business logic | search |
| [react.dev: Rules of React: Components and Hooks must be pure](https://react.dev/reference/rules/components-and-hooks-must-be-pure) | Business logic | search |
| [react.dev: You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect) | Data layer | search |
| [react.dev: Choosing the State Structure](https://react.dev/learn/choosing-the-state-structure) | Data layer | search |
| [react.dev: Sharing State Between Components](https://react.dev/learn/sharing-state-between-components) | Data layer | search |
| [TanStack Query: Query Keys](https://tanstack.com/query/latest/docs/framework/react/guides/query-keys) | Data layer | search |
| [TanStack Query: Advanced Server Rendering](https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr) | — (no SSR prefetch in this client) | search |

### Architecture methodologies and reference projects

| Source | Used in | Status |
|---|---|---|
| [Feature-Sliced Design: Overview](https://feature-sliced.design/docs/get-started/overview) | Layers, Imports and boundaries | read |
| [Feature-Sliced Design: Public API](https://feature-sliced.design/docs/reference/public-api) | Imports and boundaries | read |
| [Feature-Sliced Design: Usage with Next.js](https://feature-sliced.design/docs/guides/tech/with-nextjs) | Decisions (why not full FSD) | read |
| [Bulletproof React: Project structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md) | Layers, Imports and boundaries, Promote on the second use | read |
| [Bulletproof React: API layer](https://github.com/alan2207/bulletproof-react/blob/master/docs/api-layer.md) | Data layer | read |
| [Bulletproof React: State management](https://github.com/alan2207/bulletproof-react/blob/master/docs/state-management.md) | Data layer | read |
| [Bulletproof React: Components and styling](https://github.com/alan2207/bulletproof-react/blob/master/docs/components-and-styling.md) | Component folder anatomy, Splitting components | read |
| [Bulletproof React: AGENTS.md](https://github.com/alan2207/bulletproof-react/blob/master/AGENTS.md) | Format reference for agent rules | search |
| [Juntao Qiu (martinfowler.com): Modularizing React Applications with Established UI Patterns](https://martinfowler.com/articles/modularizing-react-apps.html) | Business logic, Splitting components | partial |
| [Juntao Qiu (martinfowler.com): Headless Component](https://martinfowler.com/articles/headless-component.html) | Splitting components | read |
| [Khalil Stemmler: Client-Side Architecture Basics](https://khalilstemmler.com/articles/client-side-architecture/introduction/) | Business logic | search |
| [Khalil Stemmler: Client-Side Architecture, Layers](https://khalilstemmler.com/articles/client-side-architecture/layers/) | Business logic | read |

### Practitioners

| Source | Used in | Status |
|---|---|---|
| [Kent C. Dodds: Colocation](https://kentcdodds.com/blog/colocation) | Layers, Where does X go | partial |
| [Kent C. Dodds: State Colocation](https://kentcdodds.com/blog/state-colocation-will-make-your-react-app-faster) | Data layer | search |
| [Dan Abramov: Presentational and Container Components](https://medium.com/@dan_abramov/smart-and-dumb-components-7ca2f9a7c7d0) | Splitting components (hooks replace containers) | unavailable (HTTP 403); claim also quoted in Stemmler's Layers article |
| [TkDodo: Practical React Query](https://tkdodo.eu/blog/practical-react-query) | Data layer | read |
| [TkDodo: Effective React Query Keys](https://tkdodo.eu/blog/effective-react-query-keys) | Data layer | read |
| [TkDodo: The Query Options API](https://tkdodo.eu/blog/the-query-options-api) | Data layer | search |
| [TkDodo: React Query as a State Manager](https://tkdodo.eu/blog/react-query-as-a-state-manager) | Data layer | search |
| [TkDodo: Please Stop Using Barrel Files](https://tkdodo.eu/blog/please-stop-using-barrel-files) | Imports and boundaries | read |
| [Robin Wieruch: React Folder Structure](https://www.robinwieruch.de/react-folder-structure/) | Component folder anatomy, Promote on the second use | read |
| [Josh W. Comeau: Delightful React File/Directory Structure](https://www.joshwcomeau.com/react/file-structure/) | Where does X go (helpers vs utils), Imports and boundaries | read |
| [Alex Kondov: Tao of React](https://alexkondov.com/tao-of-react/) | Splitting components (props count), Where does X go | read |
| [profy.dev: React Folder Structure / Screaming Architecture](https://profy.dev/article/react-folder-structure) | — | unavailable (DNS failure) |

### Tooling (for a future lint rule)

| Source | Status |
|---|---|
| [eslint-plugin-boundaries](https://github.com/javierbrea/eslint-plugin-boundaries) | search |
| [Steiger (FSD linter)](https://github.com/feature-sliced/steiger) | search |
| [Biome `noBarrelFile`](https://biomejs.dev/linter/rules/no-barrel-file/) | search |

## Maintaining

- Before changing a rule, check it against the code in `client/src` and the sources above.
- If the client's conventions change (new folder, new data library), update the placement table, the
  "Known deviations" list and the changelog together.
- Possible next step: enforce "Imports and boundaries" with `import/no-restricted-paths` or
  eslint-plugin-boundaries, as Bulletproof React does.
