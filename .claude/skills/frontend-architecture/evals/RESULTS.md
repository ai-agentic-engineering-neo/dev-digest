# Skill Benchmark: frontend-architecture

**Skill version:** 1.1.0 · **Model:** claude-opus-5-5 · **Date:** 2026-11-29
**Codebase state:** working tree after the 1.1.0 fixes (`lib/severity.ts`, `src/lib/architecture.test.ts`, named exports).
**Method:** each case ran once per configuration as a subagent. The repo was read-only for the run, and every
created/changed file was written to an outputs folder. Grading: implementation outputs were overlaid on a copy of
`client/` (with `node_modules` symlinked) and checked with `tsc --noEmit` + `vitest run`. That covers the
architecture test, every case's own new tests, and file-level checks for each assertion. Baseline = the same prompt,
told not to use the Skill tool or read `.claude/skills/` or `docs/adr/` (a research folder, `docs/research/`, existed at run time and was also excluded; it was removed afterwards).

## Summary

| Case | With skill | Without skill | Tokens (with / without) | Time (with / without) |
|---|---|---|---|---|
| pr-list-severity-filter | 6/6 | 6/6 | 114k / 123k | 190s / 302s |
| share-duration-formatter-across-routes | 6/6 | 6/6 | 77k / 76k | 68s / 66s |
| review-structure-patch | 6/6 | 6/6 | 73k / 78k | 80s / 96s |
| **Total** | **18/18 (100%)** | **18/18 (100%)** | 88k / 92k avg | 113s / 155s avg |

## Analysis

- **The assertions don't discriminate any more, and that is the main finding.** The baseline reached the same
  placements because the repo now carries the rules itself. Several baseline runs explicitly cited
  `src/lib/architecture.test.ts` (no cross-route imports, no `export *`, no default exports). They also followed
  the conventions in `client/CLAUDE.md` (hooks in `lib/hooks`, strings in `messages/en`), and they reused
  `lib/severity.ts`, which exists after the fixes. On the pre-fix codebase the cross-route import would have been the
  nearest example to copy.
- **Qualitative differences in favour of the skill:**
  - In `pr-list-severity-filter` the baseline edited the design system (`vendor/ui/primitives/Chip.tsx`, plus the
    showcase) to add a `pressed` prop. That is scope creep into the vendored package. The with-skill run left
    `vendor/ui` alone and named the limitation instead.
  - With the skill, reviews use the skill's vocabulary: "domain helper vs domain-free util", "named by topic",
    "promote on the second consumer", "shared too early". Baseline reviews flag the same issues, with less reasoning.
  - The with-skill runs were faster on 2 of 3 cases and used slightly fewer tokens on average.
- **Weak spot to cover next time:** cases where the automated test can't help. For example: choosing the
  nearest common ancestor vs `lib/`, naming a new shared module, or splitting a component that mixes domain rules,
  state and rendering. The next iteration should replace one passing case with such a task, ideally run on a commit
  before 1.1.0 (`a71708e`) to measure the skill without the test's help.

## Trigger evals (`trigger-evals.json`, 20 queries, 1 run each)

Run with skill-creator's `scripts/run_eval` in an isolated copy of `.claude/skills`, so the shared checkout was not
touched (`run_eval` writes temporary files into `.claude/commands/`).

| Description | Should-trigger hit | Should-not-trigger correct |
|---|---|---|
| 1.0/1.1 (current) | 1/10 | 10/10 |
| candidate ("Load it FIRST, before exploring…") | 1/10 | 10/10 |

- **Harness caveat:** `run_eval` counts a trigger only if the *first* tool call is `Skill`/`Read` of the skill.
  For "where should this code go" queries, Claude's first move is to look at the code (`Bash`/`Glob`), so the
  metric reads ~0 even when the skill would be loaded a step later. In a first attempt, `engineering-insights`
  (the repo's "call me first" skill) also pre-empted every query. It was removed from the isolated copy for the runs above.
- **No false positives:** the near-misses (render bug, Tailwind conversion, Next.js metadata, a server
  endpoint, writing a test) never triggered it.
- **Decision:** keep the current description. The candidate gave no measurable gain under this harness. A meaningful
  trigger measurement needs a harness that looks past the first tool call, e.g. `claude plugin eval` from the skill
  directory, which runs the case folders end to end.
