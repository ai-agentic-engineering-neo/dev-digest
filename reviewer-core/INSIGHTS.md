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

### 2026-11-27 — Match injection phrases, not topics; seed skills are the regression set
**Insight:** Security skills legitimately say "## Do not flag", "prompt injection", "fetch with input"; a topic-level rule would flag them. The rules in `skill-safety.ts` match imperative attack phrases only (e.g. "do not report security", "always approve", "ignore … previous instructions"), and `server/test/skills-safety.test.ts` asserts every `SEED_SKILLS` body scans with zero findings.
**Rule:** ALWAYS add a legitimate-wording negative case next to every new rule and keep the seed test green — because a false positive locks a real skill (cannot be enabled or linked).
**Evidence:** `reviewer-core/src/skill-safety.ts` → `RULES` | test `skill-safety.test.ts` "legitimate review rules stay clean" | `server/test/skills-safety.test.ts` "seed skill … scans clean"

## What Doesn't Work

### 2026-11-27 — Adjacent unbounded regex runs made the skill scanner a ReDoS
**Insight:** The first exfiltration pattern `\]\(\s*https?:\/\/[^)\s]*\?[^)\s]*=[^)\s]*\)` has three runs that can all eat `?` and `=`, so a body like `[a](https://` + `?=`×n with no `)` backtracks in O(n³): 4 000 chars took 9 s, 20 000 would block the event loop for minutes — and the scan runs synchronously on every skill write and on read for legacy rows. Unit tests with short inputs never showed it; the pr-self-review performance pass did.
**Rule:** ALWAYS bound every repeat in `skill-safety.ts` (`{0,N}`), split neighbouring runs by the char that ends them, and keep the 20 000-char adversarial time-budget tests green — because the input is user-controlled and the scan is on the request path.
**Evidence:** `reviewer-core/src/skill-safety.ts` → `RULES` (exfiltration, hidden-text) | test `skill-safety.test.ts` "ReDoS budget"

## Codebase Patterns

### 2026-11-26 — Skills render in the user message, not the system message
**Insight:** `assemblePrompt()` puts skill bodies under `## Skills / rules` in the **user** message (after the PR description), not appended to the system prompt. The client Config tab hint `config.systemPromptHint` says skills are "appended below" the system message, which describes order, not role.
**Rule:** NEVER move skills into the system message to match UI wording — because the CI runner shares this engine and prompt-role changes alter every agent's behaviour; change the hint text instead if it confuses users.
**Evidence:** `reviewer-core/src/prompt.ts` → `assemblePrompt()` `userSections`; `client/messages/en/agents.json` → `config.systemPromptHint`

### 2026-11-30 — Observe prompt assembly here, physical LLM requests in the adapters
**Insight:** One `completeStructured` call can send several HTTP requests (schema reprompts + SDK transport retries inside the provider adapters), so a prompt-level log cannot describe real requests, usage or latency.
**Rule:** ALWAYS keep reviewer-core to content-free prompt-assembly metadata via an injected, synchronous callback (`onPromptBuilt`) — it stays pure and never logs raw prompt text or sensitive data; put per-request retries, reprompts, actual token usage and latency in the provider adapters, not in `review/run.ts`.
**Evidence:** `reviewer-core/src/review/run.ts` → `onPromptBuilt`; `reviewer-core/src/llm/openrouter.ts` → retry loop

### 2026-12-02 — Smart Diff rules are the homework table with restored globs; conflicts are pinned
**Insight:** The M3 homework rule list lost its `*` / `__` to markdown, so `classifyFile()` implements the interpreted globs (`*.lock`, `__snapshots__/`, `**/*.test.ts`); three paths match two roles and only the match order boilerplate → tests → wiring → docs → core decides them.
**Rule:** ALWAYS add a new rule to the role whose match position gives the intended result and extend the pinned-conflict test — because reordering a role or "fixing" a rule back to the literal homework text silently reclassifies `tests/__snapshots__/x.snap`, `.claude/skills/*/SKILL.md` and `e2e/README.md`.
**Evidence:** `reviewer-core/src/smart-diff/classify.ts` → `classifyFile()`; test `smart-diff.test.ts` "pinned conflict cases"

## Tool & Library Notes

## Recurring Errors & Fixes

## Session Notes

- 2026-12-02 — Smart Diff (M3) classifier `classifyFile` / `buildSmartDiff` in `src/smart-diff/` (pure, path-only, exported from `src/index.ts`, 162 unit tests green); see "Smart Diff rules are the homework table with restored globs; conflicts are pinned"

## Open Questions
