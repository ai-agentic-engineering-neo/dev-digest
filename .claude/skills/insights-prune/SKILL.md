---
name: insights-prune
disable-model-invocation: true
description: Cleans stale entries out of the repo's insights.md files. Runs only when the user types /insights-prune (optionally with files, e.g. /insights-prune server/insights.md); never as part of a feature task. Verifies every entry against the code, removes or rewrites only what is proven stale, and reports each change. Adding new lessons is the engineering-insights skill's job, not this one.
---

Scope: the files named in the arguments; none named → every `insights.md` (root, `server/`, `client/`, `reviewer-core/`, `e2e/`, `server/src/modules/repo-intel/`).
Entry format and the seven sections are defined in `.claude/skills/engineering-insights/SKILL.md` (steps 5–6); keep them as they are.

1. Run on a clean tree for those files (`git status`); a prune is committed on its own, never mixed with feature work.
2. Verify every entry against the code before judging it: does `Where:` still point at what it describes, is the symptom still true, does a `CLAUDE.md`, README, spec or test already carry the same lesson.
3. Delete only entries proven false or obsolete, or fully carried by a `CLAUDE.md`, README, spec or test; merge only clear duplicates; keep everything else with its date and meaning.
4. References: fix `file:line` when the entry stays; where the symbol is unique, prefer path + symbol without a line.
5. A resolved Open Question, or a `Fix / status: open` the code has fixed, becomes one `- resolved YYYY-MM-DD: <title> — <answer>` line in place of the old entry (or is removed if the lesson no longer helps); never keep both.
6. Unproven entries ("cause: not proven", "read from the code, not reproduced") that nobody can confirm: drop them, or mark `unverified (YYYY-MM-DD)`.
7. Keep the seven section headings, the file intro and the entry format; add no new lessons.
8. Git history keeps removed text: the commit message lists what was pruned and why.
9. Write a short report listing every removed, merged or changed entry with its reason and evidence. Last line of the final answer: `insights: pruned <files>`.
