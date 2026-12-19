# reviewer-core/ — Engineering Insights

- Read before working in this module; entries are high-confidence guidance.
- Append-only via `.claude/skills/engineering-insights` — add entries at the end of the matching section; never edit or delete existing lines.

## What Works
<!-- - **YYYY-MM-DD** — <approach that proved itself> → <when to use it>. Evidence: `path/file.ts` (`symbol`). -->

## What Doesn't Work
<!-- - **YYYY-MM-DD** — <dead end or antipattern> → <what to do instead>. Evidence: `path/file.ts` (`symbol`). -->

## Codebase Patterns
<!-- - **YYYY-MM-DD** — <convention or design decision not visible from one file>. Evidence: `path/file.ts` (`symbol`). -->

## Tool & Library Notes
<!-- - **YYYY-MM-DD** — <dependency quirk, version gotcha, surprising default> → <how to handle it>. -->
- **2026-12-19** — A review hangs for many minutes although `OpenRouterProvider` sets a 90 s timeout → the OpenAI SDK (v4) stops that timer when the response headers arrive, and neither it nor `completeStructured` retries a failure while reading the body. After that only the HTTP agent's 5-minute *inactivity* limit applies, so a slow or stalled body can run far longer (seen: 25 min, then "Invalid response body … Socket timeout"). Need a real limit → pass an `AbortSignal` with a total deadline to `chat.completions.create`, and set `maxTokens`, which no review call sets today. Evidence: `src/llm/openrouter.ts` (`OpenRouterProvider`, `completeStructured`), `node_modules/openai/core.js` (`fetchWithTimeout`).
- **2026-12-19** — A review with a short answer is slow or costs far more than expected → check `tokens_out` against the length of `raw_output` in the trace: a large gap is hidden reasoning. Seen on one PR, with different agents: `deepseek-v4.1-flash` used 8K–33K output tokens for answers of 2K–4K characters, `deepseek-v4-flash` only 124–505 for answers of 0.5K–2K. "Keep it short" in the prompt limits only the visible answer → change the agent's model, or narrow what the prompt asks it to analyze. Evidence: `src/llm/openrouter.ts` (`completeStructured`, `completion_tokens`), `../docs/agent-prompts/choosing-a-model.md` (its ~1.5K output estimate doesn't hold for reasoning models).

## Recurring Errors & Fixes
<!-- - **YYYY-MM-DD** — <symptom> → cause: <cause> → fix: <fix>. Evidence: `path/file.ts` (`symbol`). -->

## Session Notes
<!-- ### YYYY-MM-DD, then one bullet per point the session accomplished or decided. -->

## Open Questions
<!-- - **YYYY-MM-DD** — <unresolved question> — <where to start investigating>. -->
