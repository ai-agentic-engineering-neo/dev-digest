# server/src/modules/agents/
← Parent: [../CLAUDE.md](../CLAUDE.md) · [../../../../CLAUDE.md](../../../../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Agent CRUD — stores LLM reviewer configuration: model, system_prompt, repo_intel flag, ciFailOn threshold. Each update is versioned.

## Boundaries
- Depends on: `db/`
- Consumed by: `client/` (agent editor); `modules/reviews` (run references an agent to get its system_prompt + model)
- Do NOT: append `INJECTION_GUARD` here — it is added at run time by `assemblePrompt` in `reviewer-core`

## Entry points
- `routes.ts` — `GET /agents`, `POST /agents`, `GET /agents/:id`, `PUT /agents/:id`, `DELETE /agents/:id`

## Documentation
- Agent prompt conventions: [`../../../../docs/agent-prompts/README.md`](../../../../docs/agent-prompts/README.md)
- E2E flow 03: [`../../../../e2e/specs/`](../../../../e2e/specs/)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../../../../engineering-insights-research.md))*

## Conventions
- **`PUT /agents/:id` versions the change** into `agent_versions` — prompt history is preserved.
- Two built-in agents are seeded: `general-reviewer` and `security-reviewer`. They can be edited in the UI.
- `ciFailOn` (default `critical`) is the merge gate threshold — determines when a CI review blocks.
- `repo_intel` flag gates per-agent repo context enrichment independently of the global `REPO_INTEL_ENABLED`.

## Gotchas
- `system_prompt` stored in DB does NOT include `INJECTION_GUARD` — it is appended at run time. Do not add it manually.
- Deleting a built-in agent removes it permanently; re-seed with `pnpm db:seed` to restore (only if the agents table is empty).
