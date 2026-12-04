# Enforcement: dependency-cruiser

The dependency rule is only real if a machine checks it. Folder conventions alone get bypassed
(Allegro). Graça runs Deptrac in CI. For TypeScript we use **dependency-cruiser**, already a
server dependency.

## Commands (run in `server/`)

| Command | What it does |
|---|---|
| `pnpm lint:arch` | Checks `src/` against `.dependency-cruiser.cjs`. Violations listed in `.dependency-cruiser-known-violations.json` are ignored; any **new** one fails (exit code = number of errors) |
| `pnpm lint:arch:baseline` | Rewrites the known-violations file from the current code |
| `pnpm exec depcruise src --config .dependency-cruiser.cjs --no-ignore-known --output-type err-long` | Shows every violation, including baselined ones, with the rule comment |
| `pnpm exec depcruise src/modules/<m> --config .dependency-cruiser.cjs --output-type err` | Checks one module |

CI runs the same check as the step **"Architecture boundaries"** in
`.github/workflows/server-unit.yml` (typecheck job). It's inlined, not `pnpm lint:arch`, because
`server/package.json` may be a local skip-worktree variant.

## Baseline policy

- The baseline holds the violations that existed when the rules were introduced (39 on
  2026-12-02). It is a **to-do list, not a permission slip**.
- **Never** regenerate the baseline to make a new violation pass. Fix the design.
- **Do** regenerate it in the same commit as a refactor that removes violations, so the list
  only shrinks. Check the diff: entries should only disappear.
- A baselined edge that changes slightly (file renamed, import moved) shows up as new. Fix it
  properly rather than re-baselining.
- **Generate the baseline from the code you commit.** If your working tree holds someone
  else's uncommitted changes, the baseline describes a tree that CI never sees, and CI fails.
  In that case generate it in a clean `git worktree` of your commit.
- **Stable paths:** baseline entries store the path of each dependency. `preserveSymlinks: true`
  keeps pnpm's symlink path (`node_modules/drizzle-orm/index.cjs`) instead of the virtual-store
  path (`node_modules/.pnpm/drizzle-orm@0.45.4_<peers>/…`). Without it, any lockfile change that
  alters a peer suffix (adding eslint did) turns known violations into "new" ones. Don't remove
  that option. If an entry still contains `.pnpm`, something re-enabled real paths.

## The rules (`server/.dependency-cruiser.cjs`)

| Rule | From | Forbidden to |
|---|---|---|
| `domain-is-pure` | `modules/*/domain/**`, `domain.ts` | application, http, repositories, `src/db`, `src/adapters`, platform I/O, Drizzle/postgres, Fastify, SDKs |
| `domain-uses-shared-types-only` | domain | runtime (non-`import type`) imports of `src/vendor/shared` |
| `application-depends-on-ports-only` | `application/**`, `service.ts`, `ports.ts` | http, repositories, `src/db`, `src/adapters`, `platform/{config,contained-read,container,jobs,prompts,sse}`, Drizzle/postgres, Fastify, SDKs |
| `http-does-not-touch-persistence` | `http/**`, `routes.ts` | repositories, `src/db`, Drizzle/postgres |
| `persistence-only-in-infrastructure` | any file in `src/modules/` except repositories | `src/db`, Drizzle/postgres |
| `infrastructure-does-not-import-http` | repositories, `src/db`, `src/adapters` | routes |
| `adapters-do-not-know-modules` | `src/adapters/**` | `src/modules/**`, `platform/container.ts` |
| `no-cross-module-internals` | `src/modules/<a>/**` | `src/modules/<b>/**` except `<b>/index.ts` and `_shared/` |
| `no-circular-at-runtime` | `src/**` | runtime cycles (type-only cycles tolerated) |

All rules are `severity: 'error'`.

## How the config works (and its traps)

- **Rings are recognised by path regex**: folder names (`domain/`, `application/`,
  `infrastructure/`, `http/`) or flat file names (`domain.ts`, `service.ts`, `ports.ts`,
  `repository.ts`, `routes.ts`). Other file names are only covered by the persistence and
  module-wall rules.
- **Module walls use group matching**: `from.path: '^src/modules/([^/]+)/'` and
  `to.pathNot: '^src/modules/$1/'`. `$1` is the source module.
- **Type-only imports are visible** because `tsPreCompilationDeps: true`. That is how
  `import type { Container }` in a service is caught.
- **npm packages are matched both resolved and bare**: `(^|node_modules/)(pkg)(/|$)`.
  ESM-only packages like `octokit` don't resolve in dependency-cruiser and keep the bare
  specifier as their path. A `node_modules/pkg/` pattern alone silently misses them.
- **Don't add `enhancedResolveOptions.conditionNames`**: with a custom list, `drizzle-orm`
  imports vanished from the graph entirely, with no "could not resolve" either, and the
  persistence rules stopped firing. Verified on 2026-12-02.
- **`preserveSymlinks: true`** keeps npm paths free of pnpm version/peer hashes (see Baseline policy).
- **`reviewer-core` is not crawled** (`doNotFollow`). It has its own purity rules in
  `reviewer-core/CLAUDE.md`.
- When you change a rule, prove it fires. Create a throwaway file that breaks it (e.g.
  `src/modules/zz-archtest/http/routes.ts` importing `drizzle-orm`), run the check, see the
  error, delete the file.

## Adding a rule

1. Write it in `forbidden` with `name`, `severity: 'error'`, and a `comment` that says what to do
   instead. The comment is printed by `err-long` and is the developer's first hint.
2. Prove it fires (above), then run the full check.
3. If it flags existing code, decide: fix now, or regenerate the baseline in the same commit
   and say so in the PR.
4. Update the table above and the rule summary in `SKILL.md` if it changes guidance.
