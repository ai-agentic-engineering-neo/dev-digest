# Enforcement: dependency-cruiser

Rules in prose get ignored; imports are checkable. `dependency-cruiser` 17 is already a dependency of `server/` (used by the repo-intel depgraph), so no new package is needed.

> Status: **deferred by decision (2026-11-30): this skill is documentation-only.** Nothing here is installed and no check runs. The config below is a draft that was **verified against `server/src`** (139 modules, 312 deps) and is kept for a possible later step. Do not claim in reviews that an automated check exists. Installing it would touch `server/` (new config + `package.json` script) and needs the owner's explicit OK.

## Draft `server/.dependency-cruiser.cjs`

```js
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'service-no-infra',
      severity: 'error',
      comment: 'Application layer must not import ORM, HTTP framework, DB or concrete adapters. Use ports + container.',
      from: { path: '^src/modules/[^/]+/(service|run-executor)\\.ts$' },
      to: { path: ['node_modules/(drizzle-orm|fastify|postgres)/', '^src/db/', '^src/adapters/'] },
    },
    {
      name: 'routes-no-db',
      severity: 'error',
      comment: 'Routes are presentation: no direct DB/ORM access. Go through the service.',
      from: { path: '^src/modules/[^/]+/routes\\.ts$' },
      to: { path: ['node_modules/(drizzle-orm|postgres)/', '^src/db/'] },
    },
    {
      name: 'adapters-no-modules',
      severity: 'error',
      comment: 'Adapters implement ports; they must not depend on feature modules.',
      from: { path: '^src/adapters/' },
      to: { path: '^src/modules/' },
    },
    {
      name: 'modules-no-cross-repository',
      severity: 'error',
      comment: "A module must not import another module's repository. Use that module's service/facade.",
      from: { path: '^src/modules/([^/]+)/' },
      to: { path: '^src/modules/([^/]+)/repository', pathNot: '^src/modules/$1/' },
    },
  ],
  options: {
    tsConfig: { fileName: 'tsconfig.json' },
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '\\.test\\.ts$|^src/vendor' },
  },
};
```

Script (to add to `server/package.json`): `"arch:check": "depcruise src --config .dependency-cruiser.cjs --output-type err"` (non-zero exit on violation → fails CI).

## Verified behaviour (pnpm)

- With pnpm, packages resolve to `node_modules/.pnpm/<pkg>@<ver>…/node_modules/<pkg>/…`, so npm-package patterns must **not** be anchored with `^node_modules/`. Use `node_modules/(drizzle-orm|…)/`.
- `$1` capture groups work in `to.pathNot` (`pathNot: '^src/modules/$1/'`), per the rules reference.
- `severity: 'error'` makes the `err` reporter exit non-zero.

## Known violations today (the baseline)

Running the draft on the current tree reports 12 violations in 8 distinct edges, all pre-existing:

| Rule | Offender |
|---|---|
| `routes-no-db` | `modules/{pulls,settings,polling,workspace}/routes.ts` → `db/schema` and `drizzle-orm` |
| `service-no-infra` | `modules/repo-intel/service.ts` → `adapters/codeindex/extract.ts`, `adapters/astgrep/index.ts` |
| `adapters-no-modules` | `adapters/depgraph/index.ts`, `adapters/astgrep/index.ts` → `modules/repo-intel/constants.ts` |

The skill governs **new** code, so these must not fail CI on day one. Record them as a baseline (`depcruise-baseline` / `--ignore-known`, see the dependency-cruiser docs for your installed version) and fail only on new violations. Do not "fix" them as a side effect of unrelated work.

## Alternatives considered

| Option | Verdict |
|---|---|
| Docs only | Rules drift; agents ignore them |
| ESLint `no-restricted-imports` | Good IDE feedback but sees only direct imports, and `server/` has no ESLint |
| ArchUnitTS (rules as vitest tests) | Viable; adds a new dependency |
| **dependency-cruiser (chosen)** | Already installed, transitive-aware, CI-friendly |

## Practical tips

- Run in CI next to `pnpm typecheck`.
- Add a rule per new hard rule in SKILL.md; keep rule names stable so baselines stay valid.
- A violation means move the code or add a port, not loosen the regex.
