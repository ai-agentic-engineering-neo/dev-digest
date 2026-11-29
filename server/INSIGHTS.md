# server insights

Lessons that cost time. One entry per lesson, newest first: what happened → what to do.
Promote repeat offenders to "Gotchas" in [CLAUDE.md](CLAUDE.md).

- **[Context] Seeded agents have no `agent_versions` v1 row.** `seed.ts` inserts agents directly instead of through `AgentsRepository.insert`, so a seeded agent's first config or skill-link change records v2 and its version history never shows v1 → don't assume `GET /agents/:id/versions` starts at 1, and seed new agents through the same snapshot path if a test needs v1. (2026-11-29, src/db/seed.ts `seedTestQualityReviewer`)

- **[Context] `*.it.test.ts` silently skip under OrbStack.** Testcontainers fails with "Could not find a working container runtime strategy", vitest marks the suites skipped and `pnpm test` still looks almost green → run them with `DOCKER_HOST=$(docker context inspect --format '{{.Endpoints.docker.Host}}')` and check that the skipped count is 0. (2026-11-29, server/test/*.it.test.ts)
- **[Context] Drizzle `text('col', { enum: [...] })` only narrows the TS type; the migration has no CHECK constraint.** The DB accepts any string (e.g. `findings.severity`, `agent_runs.status`), so code ends up re-validating with `Severity.safeParse` → for DB-enforced values add a `check()` in the table extras and run `pnpm db:generate`, backfilling existing rows first. (2026-11-29, server/src/db/schema)
- **[Context] `server/package.json` is not skip-worktree, despite the CI comment.** `.github/workflows/server-unit.yml` says the committed package.json "may not carry" local scripts because it is skip-worktree, but `git ls-files -v server/package.json` shows `H` (tracked normally) → new scripts such as `lint:arch` can be committed; CI still inlines commands, so add the raw command to the workflow too. (2026-11-29, server/package.json)
