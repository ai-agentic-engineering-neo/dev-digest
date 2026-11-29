# frontend-architecture

**Version:** 1.1.0 (2026-11-29) · **ADR:** `docs/adr/0002-frontend-architecture-for-client.md`

Project skill: frontend architecture and code organization for React / Next.js App Router,
mapped onto this repo's `client/`. It answers *where code goes and how a module is split*: components,
constants, helpers vs utils, business logic, types, API layer, naming, barrel files, test placement.

## Files
| File | What |
|---|---|
| `SKILL.md` | The rules, a placement decision table, the `client/` map and a review checklist |
| `references/placement-examples.md` | 11 worked placement cases on `client/` paths |
| `references/tradeoffs.md` | Where sources disagree and which side this repo takes |
| `evals/` | Behaviour test cases (`<case>/prompt.md`, `case.yaml`, `graders/`), `trigger-evals.json`, `RESULTS.md` |

The mechanical rules are enforced outside the skill, in `client/src/lib/architecture.test.ts` (part of
`pnpm test`): import direction, no cross-route imports, `@/` alias across folders, no `export *` in index
files, no stray default exports. It has no dependencies: it scans import statements with regexes.

## Boundaries with other skills
| Topic | Skill |
|---|---|
| Where code lives, module shape, import direction, naming, barrels | **frontend-architecture** |
| Render purity, hooks rules, state anti-patterns, keys, a11y, memoization | `react-best-practices` |
| Next.js special files, RSC boundaries, metadata, route handlers, bundling | `next-best-practices` |
| How to write component and hook tests | `react-testing-library` |
| Backend (`server/`) layering | `onion-architecture` (separate, backend only) |

`react-best-practices` used to have a short "Code Organization" section. It now points here.

## How the rules were derived
A web research pass (2026-11-25) compared the sources below question by question. Where they
disagree, and which side this repo takes, is in `references/tradeoffs.md`. The decision record is
`docs/adr/0002-frontend-architecture-for-client.md`. The rules were checked against `client/src` on 2026-11-25. The deviations found then were fixed in 1.1.0, and the test above keeps them out.

## Sources
Tags are used in `SKILL.md` and `references/`. All pages were read on 2026-11-25.

### Official documentation
| Tag | Source | Author / date |
|---|---|---|
| NX | [Next.js: Project Structure](https://nextjs.org/docs/app/getting-started/project-structure) | Vercel, updated 2026-07-21 |
| NX-SEC | [Next.js: Data Security](https://nextjs.org/docs/app/guides/data-security) | Vercel, updated 2026-11-18 |
| NX-RSC | [Next.js: Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) | Vercel, updated 2026-10-05 |
| R-FAQ | [React (legacy): File Structure FAQ](https://legacy.reactjs.org/docs/faq-structure.html) | React team, undated |
| R-HOOKS | [React: Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks) | React team, undated |
| TQ | [TanStack Query: Does this replace client state?](https://tanstack.com/query/latest/docs/framework/react/guides/does-this-replace-client-state) | TanStack, undated |

### Architecture methodologies
| Tag | Source | Author / date |
|---|---|---|
| FSD | [Feature-Sliced Design: Overview](https://feature-sliced.design/docs/get-started/overview) · [Layers](https://feature-sliced.design/docs/reference/layers) · [Slices & segments](https://feature-sliced.design/docs/reference/slices-segments) · [Public API](https://feature-sliced.design/docs/reference/public-api) · [With Next.js](https://feature-sliced.design/docs/guides/tech/with-nextjs) | FSD community, docs v2.1 |
| BP | [bulletproof-react](https://github.com/alan2207/bulletproof-react): [project structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md) · [API layer](https://github.com/alan2207/bulletproof-react/blob/master/docs/api-layer.md) · [state](https://github.com/alan2207/bulletproof-react/blob/master/docs/state-management.md) · [components & styling](https://github.com/alan2207/bulletproof-react/blob/master/docs/components-and-styling.md) · [testing](https://github.com/alan2207/bulletproof-react/blob/master/docs/testing.md) | Alan Alickovic, active repo |
| ATOM | [Atomic Design, ch. 2](https://atomicdesign.bradfrost.com/chapter-2/) | Brad Frost, 2016 |
| JQ | [Modularizing React Applications with Established UI Patterns](https://martinfowler.com/articles/modularizing-react-apps.html) | Juntao Qiu, 2023-02-16 |

### Articles
| Tag | Source | Author / date |
|---|---|---|
| KCD | [Colocation](https://kentcdodds.com/blog/colocation) | Kent C. Dodds, 2019-06-17 |
| KCD | [State Colocation will make your React app faster](https://kentcdodds.com/blog/state-colocation-will-make-your-react-app-faster) | Kent C. Dodds, 2019-09-23 |
| KCD | [Application State Management with React](https://kentcdodds.com/blog/application-state-management-with-react) | Kent C. Dodds, 2020-07-21 |
| JC | [Delightful React File/Directory Structure](https://www.joshwcomeau.com/react/file-structure/) | Josh W. Comeau, 2022-03-15, updated 2025-12-03 |
| DA | [Presentational and Container Components](https://medium.com/@dan_abramov/smart-and-dumb-components-7ca2f9a7c7d0) (2019 update retracts the split). The page returned 403, so the update text was confirmed via a [LogRocket repost](https://blog.logrocket.com/how-to-convert-your-existing-redux-containers-to-hooks) | Dan Abramov, 2015 / 2019 |
| DA | [The Two Reacts](https://overreacted.io/the-two-reacts/) · [Impossible Components](https://overreacted.io/impossible-components/) | Dan Abramov, 2024-01-04 / 2025-04-22 |
| RW | [React Folder Structure Best Practices](https://www.robinwieruch.de/react-folder-structure/) | Robin Wieruch, updated 2026-05-05 |
| — | [Screaming Architecture: Evolution of a React folder structure](https://dev.to/profydev/screaming-architecture-evolution-of-a-react-folder-structure-4g25) | Johannes Kettmann, 2022-02-25 |
| SS | [Why utils & helpers is a dump](https://dev.to/sergeysova/why-utils-helpers-is-a-dump-45fo) | Sergey Sova, 2021-11-23 |
| TK-KEYS | [Effective React Query Keys](https://tkdodo.eu/blog/effective-react-query-keys) | Dominik Dorsch (TkDodo), 2021-06-13, updated 2022-04-23 |
| TK-BARREL | [Please Stop Using Barrel Files](https://tkdodo.eu/blog/please-stop-using-barrel-files) | Dominik Dorsch (TkDodo), 2024-07-26 |
| MH | [Speeding up the JavaScript ecosystem: The barrel file debacle](https://marvinh.dev/blog/speeding-up-javascript-ecosystem-part-7/) | Marvin Hagemeister, 2023-10-08 |
| VC | [How we optimized package imports in Next.js](https://vercel.com/blog/how-we-optimized-package-imports-in-next-js) | Shu Ding (Vercel), 2023-10-13 |

### Style guides
| Tag | Source | Author / date |
|---|---|---|
| AB | [Airbnb React/JSX Style Guide](https://github.com/airbnb/javascript/tree/master/react) | Airbnb |
| G | [Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html) | Google |

### Open-source references
| Source | What we took from it |
|---|---|
| [vercel/commerce](https://github.com/vercel/commerce) (archived 2026-10-20) | Flat `app/` + `components/` + `lib/`, with the data provider isolated in `lib/shopify/` |
| [shadcn/ui components.json](https://ui.shadcn.com/docs/components-json) | Conventional aliases `components`, `ui`, `lib`, `hooks`, `utils` |

### Secondary (search context, not used as rule sources)
- [freeCodeCamp: Reusable architecture for large Next.js applications](https://www.freecodecamp.org/news/reusable-architecture-for-large-nextjs-applications/)
- [RSC and the echo of presentational and container components](https://dev.to/fibonacid/rsc-and-the-echo-of-presentational-and-container-components-33i)
- [Max Rozen: Guidelines to improve your React folder structure](https://maxrozen.com/guidelines-improve-react-app-folder-structure) (source of the "move files around until it feels right" quote)

## Changelog
- **1.1.0** (2026-11-29): removed the research notes folder (sources stay in this README, trade-offs in `references/tradeoffs.md`). Added the automated check (`client/src/lib/architecture.test.ts`) and the
  "Automated check" section. Fixed the deviations in `client/`: `SEVERITY_LEVELS` promoted to
  `lib/severity.ts`, default exports and `X as default` re-exports removed, `export *` replaced by
  named re-exports, 30 files switched from `../../..` to `@/`. Added ADR 0002, evals and trigger
  evals, and the catalog entry. Corrected the placement examples to real code (`visibleFindings`,
  real severity values).
- **1.0.0** (2026-11-25): first version. Covers placement decision table, components, constants,
  helpers/utils/lib, business-logic layers, types, API layer, naming, barrel policy (narrow
  `index.ts`, no `export *`), colocated tests, `client/` map with import direction and known deviations.

## Updating
Bump `metadata.version` in `SKILL.md` and the version line above. Use semver: patch for wording,
minor for a new rule or section, major for reversing a rule. Add a changelog line. When `client/`
structure changes, re-check the "client/ map" section against the code.
