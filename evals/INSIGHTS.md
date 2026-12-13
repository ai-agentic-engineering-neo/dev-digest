# evals — insights

What the code of this module does not show: lasting facts about it, and the
lessons of past work sessions. Read it before working here. It is the one place
for this knowledge: the `engineering-insights` skill appends to it, and people
edit it.

- **Key Facts** is curated. Edit or remove an entry when it stops being true.
  Format: `### YYYY-MM-DD — short title`, then **What happened**, **Why** and
  **Rule**.
- Every other section is append-only. Add entries, never rewrite or delete
  them; correct one by appending a new dated entry that names it. Format:
  `- YYYY-MM-DD — <specific lesson and the action to take>. Evidence: path:line`

## Key Facts

<!-- Lasting facts about the module, promoted from the sections below. -->

## What Works

<!-- Approaches and solutions that worked here. -->

## What Doesn't Work

<!-- Dead ends and antipatterns. The most valuable section; do not skip it. -->
- 2026-12-13 — Porting a skill-creator case (`.claude/skills/<s>/evals/<case>/`) as-is fails: SkillCase quality runs have no tools, so `files/` must be inlined into the prompt via `fixtureReader` and `target: trace` graders like "last vitest run is green" cannot be checked — drop them and ask for the full file in the reply. Evidence: evals/skills/unit-testing/unit-testing.cases.ts:6
- 2026-12-13 — `evals/skills/dependency-checker` ships with upstream evals but its skill does not: the eval throws `SKILL.md not found` before any model call. Upstream has two different SKILL.md versions; the l06-evals cases (Scope section, size table, P0–P2) match the one in upstream/Lesson-06-lab-finish:.claude/skills/dependency-checker, not full-functionality:evals/skills/dependency-checker. Evidence: evals/skills/dependency-checker/dependency-checker.cases.ts:43
- 2026-12-13 — Upstream workflow trace cases assert upstream doc paths (`server/docs/api-contracts.md`, `reviewer-core/docs/pipeline.md`, `reviewer-core/insights/gotchas.md`) that do not exist here, so they fail even when the model follows this repo's CLAUDE.md. Check every `expectFilesRead` path exists and matches a CLAUDE.md "Read when" row; and `outcome: true` in results/records.jsonl only means the session ran, not that the asserts passed. Evidence: evals/workflow/review-workflow.cases.ts:27

## Codebase Patterns

<!-- Conventions and structure that are not obvious from one file. -->

## Tool & Library Notes

<!-- Quirks of dependencies and tooling. -->
- 2026-12-13 — `eval:quality` parses SKILL.md frontmatter with gray-matter (strict js-yaml): an unquoted `description` containing `: ` (e.g. `Status: approved`) throws and aborts the whole run, not just that skill. Quote such descriptions in single quotes. Evidence: .claude/skills/run-plan/SKILL.md:3

## Decisions

<!-- A decision and the reason for it. -->
- 2026-12-13 — The broken-link check strips fenced code and inline code before matching `[x](y)`, because grep regexes like `(@/|(\.\./)+)` in skill code blocks were reported as broken links. Keep link targets outside code if they must be checked. Evidence: evals/src/skill-quality.ts:25

## Recurring Errors & Fixes

<!-- An error seen more than once, with its fix. -->

## Session Notes

<!-- One dated line per work session. -->
- 2026-12-13 — Brought `evals/` from upstream/l06-evals into feat/m5-project-context-design; fixed eval:quality crash (run-plan YAML), engineering-insights heading count, and code-block false positives.
- 2026-12-13 — Ported config-loader-env-cleanup and pr-summary-fake-llm into evals/skills/unit-testing; first run 1/2 (config case answered with `vi.mock('node:fs')`, 4/7).
- 2026-12-13 — Copied dependency-checker skill from upstream/Lesson-06-lab-finish; its eval now 3/3 (severity case 4/5: zod version drift not called out).

## Open Questions

<!-- What is still unresolved. -->
