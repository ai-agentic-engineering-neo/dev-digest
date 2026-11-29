# Enforcement: dependency-cruiser

TypeScript has no built-in way to stop one layer importing another, so the rules are checked by [dependency-cruiser](https://github.com/sverweij/dependency-cruiser), which is already a server dependency (it also powers the repo-intel `DepGraph` adapter).

## Files

| File | Purpose |
|---|---|
| `server/.dependency-cruiser.cjs` | the `forbidden` rules (one per OA rule) |
| `server/.dependency-cruiser-known-violations.json` | baseline of legacy violations, ignored by `--ignore-known` |
| `.github/workflows/server-unit.yml` → job `architecture` | runs the check + the ratchet on every server or reviewer-core PR |
| `server/scripts/check-arch-baseline.mjs` | ratchet: fails on stale baseline entries and on entries the base branch doesn't have |
| `.claude/hooks/onion-check.sh` (+ `.claude/settings.json` PostToolUse) | runs depcruise on each file Claude edits under `server/src` / `reviewer-core/src`; exit 2 feeds a new violation straight back |

## Rules ↔ skill

| depcruise rule | Skill rule | Forbids |
|---|---|---|
| `oa-domain-pure` | OA-L2 | `helpers/constants/types/domain` → frameworks, ORM, SDKs, `src/db`, `src/adapters`, container, routes/service/repository |
| `oa-shared-pure` | OA-D2 | `@devdigest/shared` → anything but itself and `zod` |
| `oa-core-no-server` | OA-L3 | `reviewer-core/src` → `server/src` (except shared) |
| `oa-orm-only-in-persistence` | OA-R1, OA-F1 | anything except repositories, `src/db`, DB-backed adapters and the composition root → `drizzle-orm`, `postgres`, `db/{schema,rows,client}` |
| `oa-routes-thin` | OA-F1 | `routes.ts` → a repository |
| `oa-sdk-only-in-adapters` | OA-P1 | anything outside `src/adapters` → octokit, openai, anthropic, simple-git, ripgrep, ast-grep, dependency-cruiser, tiktoken |
| `oa-adapters-no-app` | OA-P2 | `src/adapters` → routes, services, repositories |
| `oa-no-cross-module` | OA-B1 | `modules/A/*` → `modules/B/*` (except `_shared`) |

## Commands (inside `server/`)

```sh
# check (what CI runs)
pnpm exec depcruise src ../reviewer-core/src --config .dependency-cruiser.cjs \
  --ignore-known .dependency-cruiser-known-violations.json --output-type err

# see everything, including legacy
pnpm exec depcruise src ../reviewer-core/src --config .dependency-cruiser.cjs --output-type err

# after FIXING legacy violations: shrink the baseline
pnpm exec depcruise-baseline src ../reviewer-core/src --config .dependency-cruiser.cjs \
  --output-to .dependency-cruiser-known-violations.json

# ratchet (what CI runs next): no stale entries; on PRs, no growth vs the base branch
pnpm exec depcruise src ../reviewer-core/src --config .dependency-cruiser.cjs --output-type json > /tmp/arch.json
node scripts/check-arch-baseline.mjs /tmp/arch.json --base origin/main
```

## The ratchet

The baseline may only shrink, and two checks enforce that:

1. **Stale entries fail.** If a baselined violation no longer occurs, the entry must be removed in the same PR, otherwise the fixed import could quietly come back.
2. **Growth fails on PRs.** Entries that `origin/<base>` doesn't have mean someone regenerated the baseline to swallow a new violation. `--base-file <path>` compares against a file instead (handy locally).

## The hook

`.claude/hooks/onion-check.sh` reads the PostToolUse payload, ignores anything outside `server/src` / `reviewer-core/src` and `*.test.ts`, picks a Node the depcruise CLI accepts (skips 23, falls back to nvm/Homebrew 22/24), cruises just that file with the baseline ignored, and exits 2 with the violation on stderr. ~0.6 s per edit. Without a compatible Node or installed deps it exits 0 (CI still enforces). Review or disable it via `/hooks`.

Gotchas:

- **Node 23 is refused** by the depcruise CLI (`^20.12 || ^22 || >=24`). CI uses Node 22. Locally: `PATH=~/.nvm/versions/node/v22.x/bin:$PATH pnpm exec depcruise …`.
- `preserveSymlinks: true` keeps pnpm paths version-free (`node_modules/drizzle-orm/…` instead of `.pnpm/drizzle-orm@0.45.4…/…`), so a dependency bump doesn't invalidate the baseline.
- `tsPreCompilationDeps: true` means `import type` counts. A type import of a row is still coupling.
- The baseline is regenerated only to **remove** fixed entries; the ratchet rejects growth. Fix the import, or change the rule in a reviewed PR with a reason.
- `server/package.json` is `skip-worktree`, so there is no `arch:check` script: CI calls `pnpm exec depcruise` directly.
- Tests (`*.test.ts`, `test/`) are excluded from the check.
