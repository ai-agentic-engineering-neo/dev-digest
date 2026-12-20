# DevDigest — agent guide

- Local-first AI PR reviewer.
- Course starter: Part-0 works end to end; each milestone (M1-M8, `README.md` → Roadmap) adds one feature.
- Empty DB tables, optional prompt slots and `T1.x`/`L04`-style comments are scaffolding — don't delete them.

## Before answering

- Identify the topic, then read its doc from "Use when" below and the relevant package's `docs/`, `specs/` and `INSIGHTS.md` FIRST (if present) — they're curated and may already answer it.
- Then read code.
- Record non-obvious findings as you go, and at the end of a meaningful task run the `engineering-insights` skill (`.claude/skills/engineering-insights/SKILL.md`; append-only, no duplicates). Do not skip the wrap-up.

## Commands

- `./scripts/dev.sh` — Postgres + migrate + seed + API :3001 + web :3000 (`--db-only`, `--no-seed`, `--no-client`)
- `./scripts/e2e.sh` — hermetic e2e on isolated ports
- `git config core.hooksPath .githooks` — once per clone; blocks a push when the self review found something critical
- Package managers — run commands inside the package:
  - **pnpm**: `server/`, `client/`
  - **npm**: `reviewer-core/`, `e2e/`
- After a change, typecheck + test every package you touched.

## Conventions (not obvious from code)

- NOT a monorepo workspace — each package has its own package.json/lockfile; cross-package code is shared via tsconfig path aliases.
- `server` imports `reviewer-core` as TS source — a reviewer-core change is a server change; run both test suites.
- `@devdigest/shared` exists twice — change both, then diff them:
  - `server/src/vendor/shared` (used by server + reviewer-core)
  - `client/src/vendor/shared` (a copy that has already drifted)
- Package knowledge lives in two folders:
  - `docs/`: how something works now
  - `specs/`: what it must do; a PR that changes this behavior also updates the spec
- One package → that package's folders; several packages → root `docs/` and `docs/specs/`.

## Do-not-touch

- `server/src/db/migrations/` — never hand-edit; generate a new migration.
- Security posture: the API is unauthenticated by design (loopback + Host/Origin guard). Don't widen CORS, bind address or Docker ports unless asked.
- Secrets never go in git, the DB or `AppConfig`. Never commit `.env` or `server/clones/`.
- Never run `docker compose down -v` — it deletes the `devdigest_pgdata` volume.

## Use when

- Stack, architecture, review flow, how to run → read `README.md`
- Adding/moving tests or editing CI workflows → read `TESTING.md`
- Before opening a PR → ask the user to run `/pr-self-review`
- Editing an agent's system prompt or default model → read `docs/agent-prompts/`
- Working inside a package → read its AGENTS.md: `server/AGENTS.md`, `client/AGENTS.md`, `reviewer-core/AGENTS.md`, `e2e/AGENTS.md`
- Exception: `e2e/specs/` holds test-flow JSON, not requirements.
