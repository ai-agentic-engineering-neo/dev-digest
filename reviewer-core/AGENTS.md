# reviewer-core/ — `@devdigest/reviewer-core`

- Pure review engine: diff → `assemblePrompt` → injected `LLMProvider` → structured output → `reduceReviews` → `groundFindings`.
- Consumed by `server/` as TypeScript source (path alias).
- It never emits JS.
- Read `./INSIGHTS.md` before working here.

## Commands

```sh
npm ci
npm test             # vitest, stubbed LLM, no keys/network
npm run typecheck    # == build
```

## Where things live

- `src/review/run.ts`: `reviewPullRequest` entrypoint; `src/review/reduce.ts`: merge + score.
- `src/prompt.ts`: prompt assembly, `wrapUntrusted`, `INJECTION_GUARD`.
- `src/grounding.ts`: citation gate. `src/llm/`: OpenRouter provider + structured output.
- `src/index.ts`: public API. Tests in `test/`.

## Invariants — do not break

- **No I/O.** No DB, filesystem, GitHub, or env reads. `pnpm check:layers` in `../server` checks the imports, so run it after changing them. The only side effect is the injected `LLMProvider`. Callers own persistence and streaming.
- **Grounding is mandatory:** findings whose lines don't hit a diff hunk are dropped, and the score is recomputed from the survivors. Never trust the model's score.
- **Prompt-injection defense is the shared `INJECTION_GUARD` + `<untrusted>` wrapping.** Don't add keyword/denylist scanning of untrusted text; harden the guard instead.
- Optional prompt slots (`skills`, `memory`, `specs`, `callers`, `repoMap`) are omitted when empty; keep that contract so the prompt is unchanged when they're absent.

## Gotchas

- `@devdigest/shared` resolves to `../server/src/vendor/shared` — contract changes happen there.
- ESM: relative imports carry the `.js` extension (`../prompt.js`).

## Use when

- Changing the pipeline, public API or prompt slots → read `README.md`
- Timeouts, retries or cost of a model call → read `docs/llm-provider.md`
- Changing the line check, score, verdict or blockers → read `specs/review-output.md`
- A change affects how system prompts become messages → read `../docs/agent-prompts/README.md`
