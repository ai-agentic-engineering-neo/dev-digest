# reviewer-core insights

Lessons that cost time. One entry per lesson, newest first: what happened → what to do.
Promote repeat offenders to "Gotchas" in [CLAUDE.md](CLAUDE.md).

- **[Decision] "No behaviour change without the new slot" cannot mean byte-identical prompts when the guard changes.** `INJECTION_GUARD` is in every system prompt, so rewording it for M3 intent changed prompts without intent too → for an optional prompt slot, assert that omitting it equals passing it empty (no section, no extra rule) instead of comparing with the old prompt text. (2026-11-30, src/prompt.ts `INJECTION_GUARD`, test/prompt.test.ts)

- **[Decision] Every field in LLM output is model-controlled, `kind` included.** `groundFindings` used to skip the line check for `kind` in {hook, secret_leak, …}, so injected diff text could add unchecked findings by setting `kind: "hook"` → gates never relax on a field the model fills; full-file exemption is opt-in via `fullFileKinds` and only for trusted scanners. (2026-11-29, src/grounding.ts `TRUSTED_FULL_FILE_KINDS`)
