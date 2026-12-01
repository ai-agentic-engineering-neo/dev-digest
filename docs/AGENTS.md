# docs/
← Parent: [../CLAUDE.md](../CLAUDE.md)

## Purpose
Human-readable documentation — agent prompt conventions and canonical prompt files referenced at runtime.

## Boundaries
- Depends on: n/a
- Consumed by: developers authoring agent prompts; `server/src/db/seed.ts` (reads prompt text for seeding)
- Do NOT: treat these files as the runtime source of truth — the DB is. Always edit here AND push to the agent via `PUT /agents/:id`.

## Entry points
- [`agent-prompts/README.md`](./agent-prompts/README.md) — prompt authoring guide (required reading before writing a reviewer prompt)
- [`agent-prompts/general-reviewer.md`](./agent-prompts/general-reviewer.md) — general reviewer canonical prompt
- [`agent-prompts/security-reviewer.md`](./agent-prompts/security-reviewer.md) — security reviewer canonical prompt
- [`agent-prompts/performance-reviewer.md`](./agent-prompts/performance-reviewer.md) — performance reviewer prompt

## Documentation
- Prompt authoring guide: [`./agent-prompts/README.md`](./agent-prompts/README.md)
- Engineering insights research: [`../engineering-insights-research.md`](../engineering-insights-research.md)

## Conventions
- **DB is source of truth at runtime.** These files are the human-readable originals — when you change a prompt, edit here AND push via `PUT /agents/:id` (versioned into `agent_versions`).
- **Do not describe JSON shape in prompts.** The output schema is enforced out-of-band by `response_format: { type: 'json_schema' }` — adding a JSON layout in prose conflicts with the schema and corrupts output.
- **Use schema vocabulary.** Severity: `CRITICAL | WARNING | SUGGESTION`. Verdict: `request_changes | approve | comment`. Do not introduce alternate scales.
- Every prompt must include: severity rubric + verdict semantics + findings discipline (see `agent-prompts/README.md` checklist).

## Gotchas
- `INJECTION_GUARD` is appended by `assemblePrompt` automatically — do not add it to prompt files.
- `verdict` is passed through from the model unchanged; wrong verdict mapping in the prompt reaches the UI unchanged.
