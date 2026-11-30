# Insights — reviewer-core

Dated discoveries and decisions. Not loaded by default.
Promote an entry to `reviewer-core/AGENTS.md` → Gotchas only if dropping it would make Claude err.

## 2026-11-24 — Why single-pass is the studio default
Map-reduce makes one LLM call per file: slower, and one transient 5xx fails the whole run. The whole diff fits typical context windows, so the server pins `single-pass` (`server/src/modules/reviews/constants.ts`).

## 2026-11-29 — [Decision] Output language is pinned in `assemblePrompt`, not in each agent's stored prompt
Some models answered in Chinese (finding titles/rationale) when the diff or context had non-English text. The English-only rule is a shared trusted `OUTPUT_LANGUAGE_RULE` appended after `INJECTION_GUARD`, so it covers built-in, custom and CI agents and needs no DB/seed prompt edits (stored agent prompts are not rewritten). Rejected: editing each seeded prompt (custom agents would still drift). It is a prompt nudge, not a guarantee — if a model still switches language, add a language check after parsing instead of strengthening the wording.
Evidence: reviewer-core/src/prompt.ts, reviewer-core/test/prompt.test.ts
