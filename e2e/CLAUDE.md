# `@devdigest/e2e` — browser e2e
← Parent: [../CLAUDE.md](../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Deterministic browser e2e flows against the full seeded stack, driven by Vercel `agent-browser` (Rust + CDP). No Playwright, no LLM, no API key.

## Boundaries
- Depends on: `agent-browser` CLI (global npm install), running stack (API :3001 + web :3000 + Postgres), seeded demo data
- Consumed by: CI workflow `.github/workflows/e2e-web.yml`
- Do NOT: use the AI `chat` command in flow specs; flows must be deterministic and key-free

## Entry points
- `specs/*.flow.json` — flow definitions (JSON list of agent-browser commands)
- `run.ts` — flow runner (iterates specs, passes `{BASE}` substitution)

## Documentation
- README: [`./README.md`](./README.md)
- Flow specs: [`./specs/`](./specs/)
- Testing strategy: [`../TESTING.md`](../TESTING.md)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../engineering-insights-research.md))*

## Conventions
- **Locators are deterministic only** — use `--url`, `--text`, `find role|text|label`; never `chat`.
- **Flows target read-only seeded data** — `acme/payments-api`, PR #482, the two built-in agents. Nothing triggers a model call.
- **`wait --url` / `wait --text` are the assertions** — they time out and exit non-zero if the condition never holds.
- **Use the hermetic runner locally** (`./scripts/e2e.sh`) — it spins up an isolated, freshly-seeded stack on alternate ports and tears it down. Safe while your dev stack is running.

## Gotchas
- **Flows 02/04/05 assume `acme/payments-api` is the only repo.** A dev DB with other imported repos makes those flows land on the wrong one and fail. Always use `./scripts/e2e.sh` locally.
- **Never `docker compose down -v`** — `-v` deletes the `devdigest_pgdata` volume along with every real repo and review you've imported.
- Failure screenshots land in `e2e/test-results/` (git-ignored; uploaded as CI artifact by `e2e-web.yml`).
- `agent-browser` must be installed globally once: `npm i -g agent-browser && agent-browser install`.
