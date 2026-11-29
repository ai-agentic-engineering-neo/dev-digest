# LLM providers and cost

How the server picks an LLM provider for an agent, how structured output is retried, and
where `agent_runs.cost_usd` comes from. Where keys are stored: [`../README.md`](../README.md)
("Where keys live"). How cost is summed in the PR list: [pr-list-aggregates.md](pr-list-aggregates.md).

## Resolving a provider

`container.llm(id)` serves `'openai' | 'anthropic' | 'openrouter'`:
`server/src/platform/container.ts:137` (`Container.llm`).

1. A test override (`buildApp({ overrides: { llm } })`) wins.
2. Otherwise a cached instance per id. The cache is dropped by `invalidateSecretCaches()` after a
   key is saved.
3. Otherwise `buildLlm` reads the key from `SecretsProvider` and throws `ConfigError` when it is
   missing: `server/src/platform/container.ts:164` (`Container.buildLlm`).

| id | class | lives in |
|---|---|---|
| `openai` | `OpenAIProvider` | `server/src/adapters/llm/openai.ts` |
| `anthropic` | `AnthropicProvider` (tool-use for structured output) | `server/src/adapters/llm/anthropic.ts` |
| `openrouter` | `OpenRouterProvider` (OpenAI SDK against OpenRouter), built with an injected `estimateCost` | `reviewer-core/src/llm/openrouter.ts` |

The review executor resolves by `agent.provider`; a missing key fails only that agent's run
(see [review-execution.md](review-execution.md)). `llmWithKey` builds an uncached provider from a
candidate key for Settings' "Test connection", so a typo never overwrites a working key:
`server/src/platform/container.ts:153` (`Container.llmWithKey`).

## The intent call

The PR intent is not tied to an agent. Its provider and model are the `review_intent` feature model
(Settings → Feature Models, default `openrouter` / `deepseek/deepseek-v4-flash`):
`server/src/modules/intent/application/ensure-pr-intent.ts:118` (`resolveFeatureModel`),
`server/src/vendor/shared/contracts/platform.ts:53` (`review_intent`).

- One `completeStructured` call per computation with `maxRetries: 0`, `temperature: 0.1` and
  `maxTokens: 1200`, so a bad answer is not reprompted:
  `server/src/modules/intent/infrastructure/llm-intent.extractor.ts:74` (`completeStructured`).
  `maxRetries: 0` turns off the reprompt loop only; the OpenRouter SDK client keeps its own
  transport retries (default 2) and 90 s timeout: `reviewer-core/src/llm/openrouter.ts:78`
  (`new OpenAI`).
- `config_error` (missing key) passes through; any other failure becomes
  `intent_extraction_failed` (502): `server/src/modules/intent/infrastructure/llm-intent.extractor.ts:99`
  (`catch`), `server/src/http/error-status.ts:32`.
- Tokens and `cost_usd` are stored in `pr_intent` ([data-model.md](data-model.md#pr_intent-columns))
  and shown in the run log line. They are not added to `agent_runs`, so the PR list cost does not
  include them. A failed call stores nothing.

## Structured output: retry and repair live in the provider

The engine makes one `completeStructured` call per chunk and does not retry itself. Each provider
runs its own loop of `maxRetries + 1` attempts (provider default `maxRetries = 2`):

- send the request with the Zod schema converted to JSON Schema;
- `parseWithRepair(schema, raw)`; on success return data, tokens, cost, raw text and `attempts`;
- on failure append the model's answer plus a re-prompt with the validation error and try again;
- after the last attempt, throw. The run then fails with that message.

References: `reviewer-core/src/llm/openrouter.ts:86` (`OpenRouterProvider.completeStructured`),
`server/src/adapters/llm/anthropic.ts:89` (`AnthropicProvider.completeStructured`),
`server/src/adapters/llm/openai.ts:88` (`OpenAIProvider.completeStructured`).
Tokens are summed over **all** attempts, so a repaired answer costs more than one call.

## Where `cost_usd` comes from

```mermaid
flowchart TD
  CALL["completeStructured attempt(s)"] --> P{"provider"}
  P -->|openrouter| API{"usage.cost in response?"}
  API -->|yes| C1["sum of usage.cost (real USD)"]
  API -->|no| PB{"PriceBook has live price?"}
  PB -->|yes| C2["tokens × OpenRouter /models price"]
  PB -->|no| ST
  P -->|openai / anthropic| ST{"static PRICING table has model?"}
  ST -->|yes| C3["tokens × table price"]
  ST -->|no| NULL["null (unknown cost)"]
```

- **OpenRouter** asks for `usage: { include: true }` and sums `usage.cost` across attempts. Only
  if no attempt reported a cost does it call the injected estimator:
  `reviewer-core/src/llm/openrouter.ts:127` (`apiCost`), `reviewer-core/src/llm/openrouter.ts:137` (`costUsd`).
- The injected estimator is `PriceBook.estimate`: live prices from OpenRouter `/models`, cached for
  6 h, refreshed lazily in the background. It is synchronous, so the first call after a cold start
  returns the fallback: `server/src/platform/price-book.ts:34` (`PriceBook.estimate`).
  The fallback is the static table: `server/src/platform/container.ts:114` (`Container.priceBook`).
- **OpenAI and Anthropic** use only the static table, per 1M tokens:
  `server/src/adapters/llm/anthropic.ts:135` (`estimateCost`),
  `server/src/adapters/llm/pricing.ts:37` (`estimateCost`). An unknown model gives `null`, never 0.

## From call cost to run cost

- The engine adds up chunk costs, and **one** null chunk makes the whole run cost null:
  `reviewer-core/src/review/run.ts:188` (`costUsd`). In single-pass there is one chunk.
- Success: the executor stores that value in `agent_runs.cost_usd`.
- Failure or cancel: `cost_usd = null` and tokens `0/0`, whatever was spent
  ([run-events-and-trace.md](run-events-and-trace.md#failure-and-cancel)).

So `cost_usd = null` has three meanings today: the model is not priced, the run failed or was
cancelled, or the run predates cost storage. The UI shows these as "—", never `$0.00`.

## Present but not wired

These exist in `server/src/platform/` but nothing in `src/` imports them:

- `routeModel` (cheap vs capable model per task kind) and `PromptCache` (TTL cache by prompt
  hash): `server/src/platform/model-router.ts:27` (`routeModel`),
  `server/src/platform/model-router.ts:44` (`PromptCache`). Agents use exactly `agent.model`.
- `buildRunTrace`: `server/src/platform/trace-builder.ts:37` (`buildRunTrace`). The executor builds
  its trace inline instead.

## Pitfalls

- The static table has approximate prices and few models. A new OpenAI or Anthropic model gives a
  null cost until it is added to `PRICING`.
- `server/src/platform/model-router.ts` contains a literal NUL character, so `grep` treats it as
  binary. Use `grep -a`.
