# Insights

Lessons learned in this package: traps, non-obvious behaviour, approaches that
failed and why. Read before changing non-trivial code here. Maintained by the
`engineering-insights` skill (`.claude/skills/engineering-insights/SKILL.md`).
Append-only: newest at the bottom of each section. Corrections go in as
`> **Superseded YYYY-MM-DD:** …`, never as deletions.

Entry format (Session Notes and Open Questions are `- YYYY-MM-DD — …` one-liners):

```
### YYYY-MM-DD — short imperative title
**Insight:** symptom + root cause — what is non-obvious
**Rule:** ALWAYS/NEVER <action> — because <reason>
**Evidence:** path/to/file.ts → symbolName() | test name | command
```

Only add an entry if it is non-obvious from reading the code, specific, and
actionable cold.

---

## What Works

## What Doesn't Work

## Codebase Patterns

### 2026-11-26 — Skills render in the user message, not the system message
**Insight:** `assemblePrompt()` puts skill bodies under `## Skills / rules` in the **user** message (after the PR description), not appended to the system prompt. The client Config tab hint `config.systemPromptHint` says skills are "appended below" the system message, which describes order, not role.
**Rule:** NEVER move skills into the system message to match UI wording — because the CI runner shares this engine and prompt-role changes alter every agent's behaviour; change the hint text instead if it confuses users.
**Evidence:** `reviewer-core/src/prompt.ts` → `assemblePrompt()` `userSections`; `client/messages/en/agents.json` → `config.systemPromptHint`

### 2026-11-30 — Observe prompt assembly here, physical LLM requests in the adapters
**Insight:** One `completeStructured` call can send several HTTP requests (schema reprompts + SDK transport retries inside the provider adapters), so a prompt-level log cannot describe real requests, usage or latency.
**Rule:** ALWAYS keep reviewer-core to content-free prompt-assembly metadata via an injected, synchronous callback (`onPromptBuilt`) — it stays pure and never logs raw prompt text or sensitive data; put per-request retries, reprompts, actual token usage and latency in the provider adapters, not in `review/run.ts`.
**Evidence:** `reviewer-core/src/review/run.ts` → `onPromptBuilt`; `reviewer-core/src/llm/openrouter.ts` → retry loop

## Tool & Library Notes

## Recurring Errors & Fixes

## Session Notes

## Open Questions
