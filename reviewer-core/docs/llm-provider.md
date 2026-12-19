# LLM providers

How the engine calls a model, and how time limits, retries and cost work. For how the prompt is built, see [`../../docs/agent-prompts/README.md`](../../docs/agent-prompts/README.md).

## Who provides the model

The engine never creates a provider. The caller passes one in as `llm`, so tests can use a fake one. A review only uses `completeStructured`: it sends messages and a schema, and gets back checked data, token counts and cost.

| Provider | Code |
|---|---|
| OpenRouter | `src/llm/openrouter.ts`, in this package |
| OpenAI, Anthropic | `../server/src/adapters/llm/` |

The `LLMProvider` type is in `@devdigest/shared`.

## Time limits

| Provider | Limit | What it covers |
|---|---|---|
| OpenAI, Anthropic | 60 seconds | the whole call |
| OpenRouter | 90 seconds | only until the response starts |

- **OpenRouter:** once the response has started, nothing limits its total time. A slow model can keep a run waiting for many minutes. Details: [`../INSIGHTS.md`](../INSIGHTS.md).
- **OpenAI, Anthropic:** after 60 seconds the run fails, but the request itself isn't stopped. The provider may still finish it and charge for it.

## Retries

There are two kinds:

1. **The request failed** (rate limit, server error, connection problem): it's sent again.
   - OpenRouter: the OpenAI SDK retries up to 2 more times.
   - OpenAI, Anthropic: `withRetry` tries up to 3 more times, on top of the SDK's own retries. The 60-second timeout isn't retried.
2. **The answer doesn't match the schema:** the model gets the error message and tries again, up to 2 more times. `parseWithRepair` first tries to extract JSON from text around it.

Every answer is paid for, including the ones that didn't match. When a later try succeeds, the token counts and cost include all of them.

## Cost

- **OpenRouter:** the billed cost from `usage.cost`. If it's missing, an estimate from the `estimateCost` function that the caller passes in.
- **OpenAI, Anthropic:** an estimate from the price table in `../server/src/adapters/llm/pricing.ts`.
- **Unknown model price:** `null`, never 0.
- **A call that fails:** its tokens and cost are lost, even if earlier tries were charged.
