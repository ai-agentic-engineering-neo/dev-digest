# server/src/modules/reviews/
← Parent: [../CLAUDE.md](../CLAUDE.md) · [../../../../CLAUDE.md](../../../../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Review runs — orchestrates diff + repo-map assembly → `reviewer-core` → grounding gate → findings persistence. Streams live run traces via SSE.

## Boundaries
- Depends on: `reviewer-core` (via DI container), `adapters/llm`, `adapters/secrets`, `modules/repo-intel` (repo map), `db/`
- Consumed by: `client/` (run controls, findings tab, run trace stream)
- Do NOT: bypass the grounding gate — `groundFindings()` is mandatory; never persist ungrounded findings

## Entry points
- `routes.ts` — `POST /pulls/:id/review` (start run), `GET /reviews` (list), `GET /findings/:id/(accept|dismiss)`, `GET /runs/:id/events` (SSE trace), `GET /runs/:id/trace`
- `run-executor.ts` — assembles the prompt (diff + repo map + system prompt), calls `reviewer-core`, persists results

## Documentation
- Server README review context: [`../../../../server/README.md#review-context-non-obvious`](../../../../server/README.md#review-context-non-obvious)
- Agent prompt conventions: [`../../../../docs/agent-prompts/README.md`](../../../../docs/agent-prompts/README.md)
- E2E flow 04: [`../../../../e2e/specs/`](../../../../e2e/specs/)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../../../../engineering-insights-research.md))*

## Conventions
- **Grounding is mandatory** — `groundFindings()` drops findings that don't cite a real diff line. Score is recomputed from survivors; the model's self-reported score is ignored.
- **Repo intel is on by default** (`REPO_INTEL_ENABLED=true`). Each agent also has a `repo_intel` toggle. Unindexed repo → degrades silently to diff-only (no error).
- **`verdict` is passed through from the model unchanged.** It is not derived deterministically — wrong verdict mapping in the prompt reaches the UI unchanged.
- **Rate limiting:** `POST /pulls/:id/review` has a tighter per-route cap than the global 120/min.

## Gotchas
- Run executor assembles the prompt in `run-executor.ts` — this is where repo map, skills (future), memory (future), and callers are injected.
- `app.ts` reaps orphaned `running` runs on boot — single-instance assumption; replicas would need heartbeats.
- SSE connection drops silently on timeout — the run continues in the background; the client reconnects and resumes from stored trace events.
