# `@devdigest/api` — server
← Parent: [../CLAUDE.md](../CLAUDE.md)

## Session Protocol
Before work: read [`./INSIGHT.md`](./INSIGHT.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `INSIGHT.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Fastify 5 API server: imports repos and PRs, indexes codebases via repo-intel, stores agents, and runs the reviewer (diff → `reviewer-core` → grounded findings).

## Boundaries
- Depends on: `reviewer-core` (via tsconfig path alias `@devdigest/reviewer-core`), `@devdigest/shared`, Postgres, external LLMs, GitHub API, git
- Consumed by: `client/` (all UI data), `e2e/` (via full stack)
- Do NOT: import from `client/`; do NOT store secrets in the DB or git

## Entry points
- `src/server.ts` — bootstrap: calls `buildApp()`, listens on `API_PORT`
- `src/app.ts` — registers plugins + modules; reaps orphaned `running` runs on boot
- `src/modules/index.ts` — static module registry (one import + one `app.register` per feature)
- `src/platform/container.ts` — DI composition root; swap adapters here for tests

## Documentation
- README: [`./README.md`](./README.md)
- Testing strategy: [`../TESTING.md`](../TESTING.md)
- Agent prompt conventions: [`../docs/agent-prompts/README.md`](../docs/agent-prompts/README.md)
- Learnings: [`./INSIGHT.md`](./INSIGHT.md) *(append-only, governed by [engineering-insights-research.md](../engineering-insights-research.md))*

## Conventions
- **Schema-first routes.** Every route declares Zod `params`/`body` schemas via `fastify-type-provider-zod`; validation rejects invalid input with `422` before the handler runs.
- **DI for all external I/O.** LLM, GitHub, git, secrets go through injected adapters (`src/adapters/`), never imported directly in modules. Tests inject `mocks.ts`.
- **Rate limiting.** Global 120/min (disabled under `NODE_ENV=test`); tighter caps on expensive endpoints (e.g. `POST /pulls/:id/review`); SSE and `/health*` exempt.
- **SSE for run traces.** `fastify-sse-v2` streams live run events to the client on `GET /runs/:id/events`.
- **Integration tests end in `*.it.test.ts`** and are DB-backed (testcontainers Postgres). Everything else is hermetic.

## Gotchas
- Migrations are **not** applied on boot — `pnpm db:migrate` required. Missing migrations → "relation does not exist".
- DB schema includes **all milestone tables** (they sit empty until a milestone fills them).
- `reviewer-core` uses `npm ci` (not pnpm) — `scripts/dev.sh` handles this; bare `pnpm dev` skips it.
- `app.ts` reaps orphaned runs on boot — single-instance assumption; replicas would need heartbeats.
- Secrets go through `SecretsProvider` → `~/.devdigest/secrets.json`; `process.env` is fallback.

## Debug toggles (local only)
- `DEVDIGEST_PROMPT_LOG_VERBOSE=1` — enables verbose fields on the `intent.prompt.assembled` log event: sha256:8 hash per section and 60-char preview for public-allowlisted sections (`pr_title`, `commit_messages_header`). Content of `pr_body`, `plan_spec`, and `linked_issue` body is NEVER included even in verbose mode — only counts, sources, and hashes. Set in your developer shell only; never in a shared or production environment. Defined in `server/src/modules/reviews/intent-log.ts:isPromptLogVerbose()`.
