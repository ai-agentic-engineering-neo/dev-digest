# server/src/prompts/
← Parent: [../../../CLAUDE.md](../../../CLAUDE.md) · [../../CLAUDE.md](../../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Seed-time prompt strings for the built-in reviewer agents — referenced by `db/seed.ts` to populate `agents.system_prompt` on first run.

## Boundaries
- Depends on: n/a (static TS string exports)
- Consumed by: `server/src/db/seed.ts` only
- Do NOT: use these files at request time — the DB is the runtime source of truth

## Entry points
- Prompt string exports (one per built-in agent: general, security)

## Documentation
- Canonical human-readable originals: [`../../../docs/agent-prompts/`](../../../docs/agent-prompts/)
- Prompt authoring guide: [`../../../docs/agent-prompts/README.md`](../../../docs/agent-prompts/README.md)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../../../engineering-insights-research.md))*

## Conventions
- **Edit `docs/agent-prompts/*.md` first** (the human-readable canonical copy), then update the string here, then push to the agent via `PUT /agents/:id` to version the change into `agent_versions`.
- `INJECTION_GUARD` is NOT part of these strings — it is appended at run time by `assemblePrompt` in `reviewer-core/src/prompt.ts`.

## Gotchas
- Changes here only take effect for a **fresh seed** (`pnpm db:seed` on an empty agents table). To update a running agent's prompt, use `PUT /agents/:id`.
