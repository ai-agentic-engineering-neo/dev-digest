# `@devdigest/reviewer-core` — the review engine

Pure review logic: **diff → prompt → LLM → grounded findings**. No database,
GitHub, or filesystem; the only side effect is an LLM call through an **injected**
`LLMProvider`, which is what makes it mock-testable.

In the starter the **server** (`@devdigest/api`) is its only consumer — for local
reviews in the studio. (The CI runner that runs the same engine in GitHub Actions
is added back in the Export-to-CI milestone, M6.) The server wires it via a tsconfig
path alias (`@devdigest/reviewer-core` → `../reviewer-core/src`) and consumes the
TypeScript **source** directly (tsx in dev, vitest in tests). The package never
emits JS — its `build` is a type-check.

## Pipeline

```mermaid
flowchart LR
  IN["inputs<br/>diff · system prompt<br/>optional slots (intent, skills, repo map, …)"] --> PROMPT["assemblePrompt()<br/>prompt.ts"]
  PROMPT --> WRAP["wrapUntrusted() + INJECTION_GUARD<br/>fence untrusted content vs prompt injection"]
  WRAP --> LLM["LLMProvider (injected)<br/>llm/openrouter.ts"]
  LLM --> STRUCT["structured output<br/>llm/structured.ts<br/>Zod → JSON Schema · parse-with-repair"]
  STRUCT --> GROUND["groundFindings()<br/>grounding.ts<br/>mechanical citation gate vs the diff"]
  GROUND --> OUT["Review<br/>verdict · score · grounded findings"]
```

The grounding step is the mandatory gate: a finding that doesn't cite a real line
in the diff is dropped, so the engine can't hallucinate locations. The score is
recomputed deterministically from the **surviving** findings, not trusted from the
model. `review/run.ts` orchestrates the run. The engine's own default strategy is
`auto`; the studio server always passes `single-pass` unless an agent is set otherwise.

The server passes the diff, system prompt and task line, plus these optional slots
when it has them: `prDescription` (the PR body), `intent` (the derived PR intent),
`skills` (the agent's linked and enabled skills) and, when the agent's repo-intel
toggle is on, `repoMap` and `callers`
(`server/src/modules/reviews/run-executor.ts:265`, `reviewPullRequest`). `memory`
(M7) and `specs` (M5) are accepted but not passed yet. `assemblePrompt` leaves out
the section of an absent slot.

`intent` goes into a `## Stated intent` section right after the PR description: a
trusted preamble marking it as unverified claims, then the text cut to 3000
characters and wrapped as untrusted (`reviewer-core/src/prompt.ts:130`, `intent`).
`skills` are resolved bodies, joined into `## Skills / rules` and not wrapped by the
engine (`reviewer-core/src/prompt.ts:135`, `skillsBlock`).

The package also has a map-reduce path (`reduceReviews()`) and a `toReviewPayload()`
CI payload helper for M6. Deep dive: [`docs/review-engine.md`](docs/review-engine.md).

## Public API

Exported from `src/index.ts`: `assemblePrompt` / `wrapUntrusted` (prompt),
`groundFindings` / `groundingSummary` (grounding), `toJsonSchema` / `extractJson`
/ `parseWithRepair` (structured output), plus the `reviewPullRequest` entrypoint,
`reduceReviews` / `sliceDiff`, `toReviewPayload` / `countBlockers`, and `OpenRouterProvider`. Contracts (`Review`, `Finding`, `Verdict`, …) come from
`@devdigest/shared`.

## Testing

`npm test` (vitest) — hermetic units with a stubbed `LLMProvider`: prompt
assembly, the grounding gate, `toReviewPayload` selection, and a full `reviewPullRequest`. No keys,
no network. `npm run typecheck` doubles as the build. See
[`../TESTING.md`](../TESTING.md).
