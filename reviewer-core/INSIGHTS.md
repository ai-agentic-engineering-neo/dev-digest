# reviewer-core insights

Lessons that cost time. One entry per lesson, newest first: what happened → what to do.
Promote repeat offenders to "Gotchas" in [CLAUDE.md](CLAUDE.md).

- **[Decision] Every field in LLM output is model-controlled, `kind` included.** `groundFindings` used to skip the line check for `kind` in {hook, secret_leak, …}, so injected diff text could add unchecked findings by setting `kind: "hook"` → gates never relax on a field the model fills; full-file exemption is opt-in via `fullFileKinds` and only for trusted scanners. (2026-11-29, src/grounding.ts `TRUSTED_FULL_FILE_KINDS`)
