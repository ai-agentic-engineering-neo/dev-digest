# scripts/
← Parent: [../CLAUDE.md](../CLAUDE.md)

## Purpose
Dev and e2e shell scripts — idempotent stack bootstrap and hermetic e2e runner.

## Boundaries
- Depends on: Docker, pnpm, npm (for reviewer-core)
- Consumed by: developers locally and CI workflows
- Do NOT: encode business logic here — scripts orchestrate tooling only

## Entry points
- `dev.sh` — full stack bootstrap: Postgres (Docker) → migrations → seed → API :3001 + web :3000. Flags: `--no-seed`, `--no-client`, `--db-only`, `--help`.
- `e2e.sh` — hermetic e2e runner: isolated Postgres :5433 + API :3101 + web :3100; tears down after flows. Safe to run while dev stack is up.

## Documentation
- Root README quickstart: [`../README.md#quick-start-from-zero`](../README.md#quick-start-from-zero)
- E2E runner guide: [`../e2e/README.md`](../e2e/README.md)
- Engineering insights research: [`../engineering-insights-research.md`](../engineering-insights-research.md)

## Conventions
- `dev.sh` is **idempotent** — safe to re-run; only installs deps when `node_modules` is absent.
- `dev.sh` runs `npm ci` for `reviewer-core` (mixed package manager — see root CLAUDE.md cross-cutting rules).
- `dev.sh` applies migrations and seeds before starting servers.

## Gotchas
- `dev.sh` without `--no-seed` overwrites demo data on every run (seed is idempotent, so safe but noisy in logs).
- `e2e.sh` uses alternate ports and an ephemeral Postgres volume — it never touches `devdigest_pgdata`.
