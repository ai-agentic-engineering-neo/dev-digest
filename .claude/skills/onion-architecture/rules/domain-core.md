# Domain core: reviewer-core and pure logic

The centre of the onion is the part worth protecting: the review engine (diff → prompt → LLM output →
grounded findings) and the contracts it speaks. It must compile and run with no server, no DB and no
network (tenet 4).

## Data in, data out

Follow Seemann's "functional core, imperative shell": the application ring does the I/O, then hands
**values** to pure domain functions and persists what they return.

```ts
// ✗ domain function reaches out
async function scoreReview(reviewId: string, repo: ReviewRepository) { const f = await repo.findings(reviewId); … }

// ✓ the service fetches, the domain decides
const findings = await this.repo.findings(reviewId);
const summary = summarizeFindings(findings);      // pure, trivially unit-testable
```

- No `process.env`, no `fetch`, no `fs`, no SDK imports, no `container`.
- No hidden clock or randomness. Pass `now` or `rng` in when the result depends on them. (`PromptCache`
  defaulting to `now = () => 0` is the cautionary example in `server/INSIGHTS.md`.)
- Return results; throw only for programmer errors or `AppError` subclasses the caller is expected to map.

## reviewer-core specifics

- Allowed imports: its own files, `@devdigest/shared` (which resolves into `server/src/vendor/shared`), and `zod`.
- Enforced by `reviewer-core-is-pure`. Known exceptions are recorded in the baseline:
  `src/llm/openrouter.ts` and `src/llm/structured.ts` import the `openai` SDK. They are an adapter
  living in the core. Don't add more; new provider code goes in `server/src/adapters/llm/`.
- The engine takes an `LLMProvider` (a port), which is fine because the interface is ring 1.
- `server/src/platform/{grounding,prompt,structured}.ts` are re-export shims. Change behaviour in reviewer-core.

## vendor/shared specifics

- It is the innermost ring: Zod schemas, inferred types, port interfaces. It imports only `zod` and itself
  (enforced: `contracts-are-pure`).
- Changing a contract means changing both copies (`server/src/vendor/shared` and `client/src/vendor/shared`).
