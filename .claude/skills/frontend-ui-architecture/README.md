# Frontend UI Architecture skill

**Version:** 1.1.0 (2026-11-29) · **Scope:** `client/` (`@devdigest/web`) · **Entry point:** [SKILL.md](SKILL.md)

## Motivation

The client already had good habits: colocated `_components/<Name>/` folders with `constants.ts` and `helpers.ts`, and a single `lib/api.ts` → `lib/hooks/*` data path. But those habits were written down only as five lines in `client/CLAUDE.md`, and nothing enforced them because there is no ESLint config. By 2026-11-29 the code had drifted:

| Drift | Evidence |
|---|---|
| Fat pages | `pulls/[number]/page.tsx` ~185 lines, `pulls/page.tsx` ~135, `agents/[id]/page.tsx` ~124 |
| Deep relative imports | 56 `../../../…` imports vs 25 `@/` imports |
| Inline query keys, page-level invalidation | 35 inline `queryKey: [...]` arrays; `useQueryClient` in a page |
| Mixed styling | 23 `styles.ts` files + 94 `style={{}}` vs 29 `className` uses, even though Tailwind 4 + tokens are set up |
| Hardcoded copy | error states in pages bypass `next-intl` |

This skill fixes **where code lives and how it imports**. It deliberately leaves out React and Next.js correctness, which existing skills already cover:

| Already covered by | Topic |
|---|---|
| `react-best-practices` | purity, hooks, state anti-patterns, component size |
| `next-best-practices` | file conventions, RSC boundaries, async APIs, route handlers |
| `react-testing-library` | how to test |
| `zod` | schemas |

## Decisions (2026-11-29, agreed with the team)

| Question | Decision | Rule |
|---|---|---|
| Styling | **Tailwind 4 + theme tokens**; `styles.ts` is legacy and migrated when touched | S1, S2 |
| `src/lib` layout | **Flat, organized by role**; subfolders only when a role reaches 3+ files (via an ADR) | P6, C3, C4 |
| `lib/hooks/index.ts` barrel | **Direct imports** `@/lib/hooks/<domain>`; component `index.ts` stays | I4 |
| Query keys | **Mandatory `<domain>Keys` factories**; invalidation only inside mutation hooks | D2, D3 |
| Data approach | **HTTP API to Fastify only**: no Server Actions or DAL in `client/` | D6 |
| Enforcement | **dependency-cruiser + `scripts/check.mjs` with ratchet baselines** (`pnpm arch`, CI step in `client.yml`). This matches the backend's `onion-architecture`. ESLint is not needed; an alternative config is kept in `references/boundaries.md` | all |

## Files

```
frontend-ui-architecture/
  SKILL.md                         rules (IDs + severity), decision table, golden files, enforcement, checklist
  references/placement.md          folder anatomy, promotion rule, thin-page target
  references/data-layer.md         key factories, mutation-owned invalidation, state placement
  references/boundaries.md         import direction, barrels (+ ESLint alternative)
  references/styling-i18n.md       Tailwind token map, styles.ts migration, next-intl
  references/enforcement.md        the checks, ratchet baselines, output format, fua-allow exceptions
  references/full-stack-feature.md ordered server + client feature checklist (with onion-architecture)
  templates/                       component folder, thin page + View, domain hooks, messages namespace
  scripts/check.mjs                text-rule checker (ratchet, --json for PR Self Review, --summary)
  evals/triggers.json              should/shouldn't-trigger queries for the description
  evals/evals.json                 behaviour evals: expected placement for 6 realistic tasks
  README.md                        this file
```

Files in `client/` that belong to the skill: `.dependency-cruiser.cjs`, `.dependency-cruiser-known-violations.json`, `.fua-baseline.json`, and the `arch*` scripts in `package.json`.

Research notes that map every source onto the current code: [client/docs/frontend-ui-architecture-research.md](../../../client/docs/frontend-ui-architecture-research.md).

## Migration tracker

Legacy findings tolerated by the baselines. **The numbers may only go down.** Refresh this table with `pnpm arch:check --summary` (from `client/`) whenever a baseline is regenerated.

| Rule | Severity | 2026-11-29 (files) | Plan step (`docs/improvement-plan.md`) |
|---|---|---|---|
| FUA-D2 inline `queryKey` | HIGH | 35 (6) | 2.1 |
| FUA-D3 `useQueryClient` outside `lib/` | HIGH | 2 (1) | 2.1 |
| FUA-P1 fat `page.tsx` | HIGH | 4 pages | 2.3 |
| FUA-S3 hardcoded copy (heuristic) | HIGH | 42 (9) | 2.4 |
| FUA-I1 deep relative imports | MEDIUM | 39 (19) | 2.2 |
| FUA-S1 raw colours | MEDIUM | 8 (4) | 2.7 |
| FUA-S2 `style={{}}` + `styles.ts` | MEDIUM | 122 (44) | 2.7 |
| FUA-I4 `@/lib/hooks` barrel imports (depcruise) | MEDIUM | 8 | 2.2 |

## How this skill was built

The structure follows skill-authoring best practices:
- the frontmatter `description` says what the skill does, when to use it, and what is out of scope;
- `SKILL.md` stays short and links to one level of `references/` (progressive disclosure);
- the rules use concrete paths from this repo instead of generic advice;
- a checklist makes the skill usable for reviews, including the planned PR Self Review skill;
- trigger evals live next to the skill;
- the version lives in `metadata.version`.

- [Anthropic — Agent Skills overview](https://docs.claude.com/en/docs/agents-and-tools/agent-skills/overview)
- [Anthropic — Skill authoring best practices](https://docs.claude.com/en/docs/agents-and-tools/agent-skills/best-practices)
- [Claude Code — Skills](https://code.claude.com/docs/en/skills)

## Sources

✅ = read in full while building the skill · 🔎 = found through search; content checked from excerpts.

### Official documentation
- 🔎 [React — Thinking in React](https://react.dev/learn/thinking-in-react): splitting UI into components
- 🔎 [React — Choosing the State Structure](https://react.dev/learn/choosing-the-state-structure): minimal, non-duplicated state (D5)
- 🔎 [React — Managing State](https://react.dev/learn/managing-state): lifting state, context (D5)
- 🔎 [React — You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect): derived values during render (C2)
- 🔎 [React — Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks): hook vs plain function (P6, C2)
- 🔎 [React — Rules of React](https://react.dev/reference/rules): purity (C2)
- 🔎 [React — Components and Hooks must be pure](https://react.dev/reference/rules/components-and-hooks-must-be-pure)
- ✅ [Next.js — Project structure and organization](https://nextjs.org/docs/app/getting-started/project-structure): `_private` folders, `(groups)`, colocation strategies (P2, N2)
- ✅ [Next.js — How to think about data security](https://nextjs.org/docs/app/guides/data-security): three data approaches, don't mix them (D6)
- 🔎 [Next.js — Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) (N1)
- 🔎 [Next.js — Server and Client Boundary](https://nextjs.org/docs/app/guides/server-and-client-boundary): push `"use client"` down (N1)
- 🔎 [Next.js — Server Actions](https://nextjs.org/docs/app/guides/server-actions): reference for why they're excluded (D6)
- 🔎 [Next.js — Colocation (older page)](https://nextjs.org/docs/app/building-your-application/routing/colocation)
- 🔎 [Next.js blog — How to Think About Security in Next.js](https://nextjs.org/blog/security-nextjs-server-components-actions): origin of the DAL idea (D6)
- 🔎 [Redux Style Guide](https://redux.js.org/style-guide): feature folders (general background, Redux is not used)
- 🔎 [Redux FAQ — Code Structure](https://redux.js.org/faq/codestructure)

### Folder structure & architecture
- ✅ [Bulletproof React — Project Structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md): `src/` layout, one-way imports, ESLint zones (I2, boundaries.md)
- 🔎 [Bulletproof React — repository](https://github.com/alan2207/bulletproof-react)
- ✅ [Feature-Sliced Design — Overview v2.1](https://feature-sliced.design/docs/get-started/overview): layers and segments, import only from lower layers (I2)
- 🔎 [Feature-Sliced Design — Public API](https://feature-sliced.design/docs/reference/public-api): `index.ts` as public API (I4)
- 🔎 [Feature-Sliced Design — documentation repo](https://github.com/feature-sliced/documentation)
- 🔎 [Steiger — FSD linter](https://github.com/feature-sliced/steiger)
- ✅ [Robin Wieruch — React Folder Structure (2026)](https://www.robinwieruch.de/react-folder-structure/): the promotion rule, constants/utils placement (P3, C1, C3)
- ✅ [Robin Wieruch — Feature Architecture in React/Next.js](https://www.robinwieruch.de/react-feature-architecture/): features don't import each other, pages compose them (I3)
- ✅ [Josh W. Comeau — Delightful React File/Directory Structure](https://www.joshwcomeau.com/react/file-structure/): helpers vs utils, component folders (P4, C2, C3)
- 🔎 [Profy.dev — Screaming Architecture](https://dev.to/profydev/screaming-architecture-evolution-of-a-react-folder-structure-4g25)
- 🔎 [Martin Fowler — Modularizing React Applications](https://martinfowler.com/articles/modularizing-react-apps.html): view / hooks / domain / network layers (D4)
- 🔎 [Brad Frost — Atomic Design, ch. 2](https://atomicdesign.bradfrost.com/chapter-2/): background for `vendor/ui`
- 🔎 [Netguru — React Project Structure](https://www.netguru.com/blog/react-project-structure): no grab-bag helpers (C3)
- 🔎 [freeCodeCamp — Reusable Architecture for Large Next.js Applications](https://www.freecodecamp.org/news/reusable-architecture-for-large-nextjs-applications/)
- 🔎 [Makerkit — Next.js App Router Project Structure](https://makerkit.dev/blog/tutorials/nextjs-app-router-project-structure)

### Business logic & separation of concerns
- 🔎 [J. Kettmann — Path To A Clean(er) React Architecture (series)](https://dev.to/jkettmann/series/27067): API client → fetch functions → DTO → domain → hooks (D4)
- 🔎 [Kettmann — Part 6: Business Logic Separation](https://dev.to/jkettmann/path-to-a-cleaner-react-architecture-part-6-business-logic-separation-221g) (C2)
- 🔎 [Kettmann — Part 7: Domain Logic](https://dev.to/jkettmann/path-to-a-cleaner-react-architecture-part-7-domain-logic-lg)
- 🔎 [Kettmann — Domain Entities & DTOs](https://dev.to/jkettmann/path-to-a-cleaner-react-architecture-domain-entities-dtos-3ja0)
- 🔎 [Dan Abramov — Presentational and Container Components](https://medium.com/@dan_abramov/smart-and-dumb-components-7ca2f9a7c7d0): historical, superseded by hooks
- 🔎 [Codementor — Separation of Concerns with React Hooks](https://www.codementor.io/@fgerschau/separation-of-concerns-with-react-hooks-1qrkxl7l2a)
- 🔎 [ITNEXT — Headless Components](https://itnext.io/decoupling-ui-and-logic-in-react-a-clean-code-approach-with-headless-components-82e46b5820c)

### Colocation, imports, barrels
- 🔎 [Kent C. Dodds — Colocation](https://kentcdodds.com/blog/colocation) (P2)
- 🔎 [Kent C. Dodds — State Colocation](https://kentcdodds.com/blog/state-colocation-will-make-your-react-app-faster) (D5)
- 🔎 [Epic Web — Programming Style Guide](https://unpkg.com/@epic-web/config@3.2.0/docs/style-guide.md)
- 🔎 [TkDodo — Please Stop Using Barrel Files](https://tkdodo.eu/blog/please-stop-using-barrel-files) (I4)
- 🔎 [Atlassian — Faster builds when removing barrel files](https://www.atlassian.com/blog/atlassian-engineering/faster-builds-when-removing-barrel-files) (I4)
- 🔎 [Marvin Hagemeister — The barrel file debacle](https://marvinh.dev/blog/speeding-up-javascript-ecosystem-part-7/) (I4)

### Server state (TanStack Query)
- 🔎 [TkDodo — Practical React Query](https://tkdodo.eu/blog/practical-react-query): server state vs client state, custom hooks (D2, D5)
- 🔎 [TkDodo — Thinking in React Query](https://tkdodo.eu/blog/thinking-in-react-query)
- 🔎 [TanStack Query — TkDodo's blog index](https://tanstack.com/query/latest/docs/framework/react/community/tkdodos-blog): includes "Effective React Query Keys" (D2)

### Component patterns
- 🔎 [patterns.dev — React patterns](https://www.patterns.dev/react)
- 🔎 [patterns.dev — Compound Pattern](https://www.patterns.dev/react/compound-pattern)
- 🔎 [Kent C. Dodds — Compound Components with React Hooks](https://kentcdodds.com/blog/compound-components-with-react-hooks)

### Enforcement
- 🔎 [eslint-plugin-boundaries](https://github.com/javierbrea/eslint-plugin-boundaries) (I3)
- 🔎 [dependency-cruiser — rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md): the import-graph guard used here (same tool as onion-architecture)
- 🔎 [eslint-plugin-import — no-restricted-paths](https://github.com/import-js/eslint-plugin-import/blob/main/docs/rules/no-restricted-paths.md) (I2)

### Security (context for D6)
- 🔎 [OWASP — Next.js Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Nextjs_Security_Cheat_Sheet.html)

### Books
- 🔎 [Alex Kondov — Tao of React](https://alexkondov.com/tao-of-react/)

## Changelog

Versioning uses semver. **Major** means a rule was removed or reversed, **minor** means a new rule or reference was added, **patch** means wording or examples changed. Bump `metadata.version` in `SKILL.md` together with this table.

| Version | Date | Change |
|---|---|---|
| 1.1.0 | 2026-11-29 | Added automated enforcement: dependency-cruiser config + baseline, `scripts/check.mjs` text-rule ratchet with `--json`/`--summary`, `pnpm arch` CI step. Added the `fua-allow` exception format, `templates/` (verified: they typecheck, pass their tests and pass `pnpm arch` when instantiated), golden files, the full-stack feature checklist, behaviour evals and the migration tracker |
| 1.0.0 | 2026-11-29 | Initial version: P1–P6, C1–C5, D1–D6, N1–N2, I1–I5, S1–S3; Tailwind, flat `lib`, direct hook imports and key factories agreed |
