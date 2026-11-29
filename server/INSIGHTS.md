# server insights

Lessons that cost time. One entry per lesson, newest first: what happened → what to do.
Promote repeat offenders to "Gotchas" in [CLAUDE.md](CLAUDE.md).

- **[Context] `*.it.test.ts` silently skip under OrbStack.** Testcontainers fails with "Could not find a working container runtime strategy", vitest marks the suites skipped and `pnpm test` still looks almost green → run them with `DOCKER_HOST=$(docker context inspect --format '{{.Endpoints.docker.Host}}')` and check that the skipped count is 0. (2026-11-29, server/test/*.it.test.ts)
- **[Context] Drizzle `text('col', { enum: [...] })` only narrows the TS type; the migration has no CHECK constraint.** The DB accepts any string (e.g. `findings.severity`, `agent_runs.status`), so code ends up re-validating with `Severity.safeParse` → for DB-enforced values add a `check()` in the table extras and run `pnpm db:generate`, backfilling existing rows first. (2026-11-29, server/src/db/schema)
