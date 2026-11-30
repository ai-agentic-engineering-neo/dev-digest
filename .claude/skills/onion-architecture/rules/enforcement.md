# Enforcement: dependency-cruiser

Prose does not keep an architecture intact; a failing check does. `dependency-cruiser` 17.4.3 is already a
server dependency (it powers repo-intel), so the check costs no new package.

## Files

| File | Purpose |
|---|---|
| `.claude/skills/onion-architecture/assets/dependency-cruiser.cjs` | The rules, the source of truth in this skill |
| `server/.dependency-cruiser.cjs` | Installed copy, picked up automatically when you run from `server/` |
| `server/.dependency-cruiser-known-violations.json` | Baseline of violations that existed when the rules were introduced |

## Install (once)

```sh
cp .claude/skills/onion-architecture/assets/dependency-cruiser.cjs server/.dependency-cruiser.cjs
cd server
npx depcruise-baseline src            # writes .dependency-cruiser-known-violations.json
# package.json → "arch:check": "depcruise src --ignore-known --output-type err-long"
```

On 2026-11-25 the baseline held 18 violations: four routes with SQL, `settings/feature-models.ts`,
`reviews/{run-executor,diff-loader}.ts`, `repos/helpers.ts`, two adapters importing `repo-intel/constants`,
and two `openai` imports in reviewer-core.

## Run

```sh
cd server && npx depcruise src --ignore-known --output-type err-long   # or: pnpm arch:check
```

- The exit code is the number of `error` violations. Zero means clean, and known violations are listed as ignored.
- `err-long` prints each rule's `comment`, which says where the code should go instead.
- To see everything, including known violations: add `--no-ignore-known`.

## Rules

| Rule | Protects |
|---|---|
| `routes-no-drizzle` | Delivery ring has no SQL (`drizzle-orm`, `db/*`) |
| `application-no-infrastructure` | Services and helpers don't use Drizzle, `db/schema`, Fastify or concrete adapters (`db/rows.ts` types allowed) |
| `no-cross-module-repository` | A module uses another module's data only through `container` |
| `adapters-point-inward` | Adapters don't depend on feature modules |
| `contracts-are-pure` | `vendor/shared` imports only `zod` |
| `reviewer-core-is-pure` | The engine imports no server code, SDKs or I/O libraries |

`modules/repo-intel/**` and the delivery glue (`modules/index.ts`, `modules/_shared/`) are excluded on purpose.
See the comments in the config.

## Baseline discipline

- **Never** regenerate the baseline to silence a violation you just introduced. Fix the code.
- When you fix a known violation, shrink the baseline in the same change: run `npx depcruise-baseline src`
  and confirm the diff only **removes** entries. (The v18 docs describe `--baseline --baseline-mode shrink-only`;
  that flag does not exist in v17.)
- A rule change (new layer, new exception) goes in `assets/dependency-cruiser.cjs` first, then re-copy.

## Writing or changing a rule

- `path` / `pathNot` are **regular expressions** relative to the cwd (`server/`), not globs. Use `[.]` for a dot.
- npm packages resolve to `node_modules/.pnpm/<pkg>@<ver>/node_modules/<pkg>/…` under pnpm, so match
  `node_modules/<pkg>/`, which also covers reviewer-core's npm layout.
- `$1` in `to.pathNot` refers to a group captured in `from.path` (used by `no-cross-module-repository`).
- `tsPreCompilationDeps: true` makes `import type` count. That is intended: a type import still couples layers.
- Docs: rules reference and CLI reference (links in `references.md`). They describe v18. Check
  `npx depcruise --help` for what v17 actually supports.
