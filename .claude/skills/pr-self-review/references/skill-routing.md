# Skill routing: which skill reviews which files

Single source of truth for step 4. Input: `.claude/pr-self-review/files.tsv` (`status  area  path`; deleted files, status `D`, are not reviewed by LLM skills).

## Areas (assigned by `collect-diff.sh`)

| Area | Paths |
|---|---|
| `backend` | `server/**` except vendor/shared, `server/clones/**` is ignored entirely |
| `ui` | `client/**` except `client/src/vendor/shared/**` |
| `shared` | `server/src/vendor/shared/**`, `client/src/vendor/shared/**`, `reviewer-core/**` |
| `e2e` | `e2e/**` |
| `other` | everything else (docs, scripts, CI, `.claude/**`) |

## Skill -> files

| Skill | Runs when the diff contains | Notes |
|---|---|---|
| `onion-architecture` | `backend` files under `server/src/**` | New code only. Checklist at the bottom of its SKILL.md |
| `fastify-best-practices` | `server/src/**/routes.ts`, `app.ts`, `platform/**`, plugin/hook files | |
| `drizzle-orm-patterns` | `repository.ts`, `server/src/db/**` | Migrations: only flag edits to existing ones (static rule) |
| `postgresql-table-design` | `server/src/db/schema*`, new `server/src/db/migrations/*.sql` | |
| `zod` | files importing `zod`, `*/vendor/shared/**` | Zod **3.x** only |
| `frontend-ui-architecture` | `ui` `.ts/.tsx/.css` files | Placement, layering, RSC boundary |
| `react-best-practices` | `ui` `.tsx` and hook `.ts` files | Component internals |
| `next-best-practices` | `client/**/app/**`, `next.config.*`, route handlers, metadata | |
| `react-testing-library` | `*.test.tsx` / `*.test.ts` under `client/**` | |
| `security` | any `.ts/.tsx/.js/.sh/.yml` in `backend`, `ui`, `shared`, plus `.github/**` | Cross-cutting |
| `typescript-expert` | any `.ts/.tsx` in `backend`, `ui`, `shared`, `e2e` | Cross-cutting; skip if only type-trivial edits |

Not review skills (never run): `engineering-insights`, `mermaid-diagram`, `pr-self-review`.

## Hard separation rules

- `backend`-only skills (`onion-architecture`, `fastify-best-practices`, `drizzle-orm-patterns`, `postgresql-table-design`) never see `ui` files.
- `ui`-only skills (`frontend-ui-architecture`, `react-best-practices`, `next-best-practices`, `react-testing-library`) never see `server/**`.
- `shared`-area files go to `zod`, `typescript-expert`, `security`; plus the architecture skill of the side that imports them only if the diff touches that side too.
- `other`-only diff (docs/config/skills): run only `security` if scripts/CI/`.claude/settings*` changed; otherwise everything is skipped and the report says why.

## Unknown skills

Any skill dir in `.claude/skills/` not listed above: use the Scope column in `.claude/skills/README.md`
(Backend -> `backend`; Frontend -> `ui`; Full-stack -> `backend`+`ui`+`shared`; Shared -> skip). Mention it in the report so this table gets a row.
