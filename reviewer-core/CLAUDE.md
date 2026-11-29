# `@devdigest/reviewer-core` — review engine
← Parent: [../CLAUDE.md](../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Pure review engine: diff → prompt → LLM → grounded findings. No database, GitHub, or filesystem — the only side effect is an injected `LLMProvider` call.

## Boundaries
- Depends on: `@devdigest/shared` (Zod contracts, via tsconfig alias), injected `LLMProvider` (interface only)
- Consumed by: `server/` (via tsconfig path alias `@devdigest/reviewer-core` → `../reviewer-core/src`); M6 CI runner (future)
- Do NOT: import from `server/`, `client/`, or any DB/FS/GitHub adapter. Must remain pure and mock-testable.

## Entry points
- `src/index.ts` — public API barrel (`assemblePrompt`, `groundFindings`, `groundingSummary`, `toJsonSchema`, `extractJson`, `parseWithRepair`, `run`, `reduce`)
- `src/review/run.ts` — `reviewPullRequest()` orchestrator (single-pass)
- `src/grounding.ts` — `groundFindings()` citation gate
- `src/prompt.ts` — `assemblePrompt()` + `wrapUntrusted()` + `INJECTION_GUARD`

## Documentation
- README: [`./README.md`](./README.md)
- Testing strategy: [`../TESTING.md`](../TESTING.md)
- Agent prompt conventions: [`../docs/agent-prompts/README.md`](../docs/agent-prompts/README.md)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../engineering-insights-research.md))*

## Conventions
- **`LLMProvider` is injected**, never imported. Tests pass a stub; server passes the real adapter.
- **Package uses `npm` (not `pnpm`).** `scripts/dev.sh` runs `npm ci` for this package. Version drift risk vs server's `openai`/`zod` versions — watch for incompatibilities.
- **Never emits JS.** `build` is a type-check only (`npm run typecheck`); server consumes TypeScript source directly.
- **`INJECTION_GUARD` is appended by `assemblePrompt` to every system prompt** — do not add it manually in agent prompts.
- **Score is recomputed from surviving grounded findings** (`scoreFromFindings` in `src/review/reduce.ts`) — the model's self-reported score is ignored.
- **Sections with no content are omitted** from the assembled prompt (skills, memory, specs, callers — all optional slots for later milestones).

## Gotchas
- `openai` and `zod` versions in `reviewer-core/package.json` lag behind `server/package.json`; path-alias import bypasses lockfile isolation — an SDK update could break silently.
- `verdict` is currently passed through from the model (`run.ts`); it is not derived deterministically. A model that returns `request_changes` with zero findings will show that in the UI.
- `groundFindings` drops findings whose line range doesn't intersect a real diff hunk — cite real `file:line` from the diff or the finding disappears.
