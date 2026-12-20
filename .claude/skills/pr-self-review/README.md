# PR Self Review skill

**Version 1.0.0** (2026-12-20)

Reviews local changes with the project's skills before a PR. With a critical finding, they are not ready.

## When it runs

Only when you type `/pr-self-review`. `disable-model-invocation: true` stops Claude from starting it.

## Read-only

- `disallowed-tools` turns off Claude's file editing tools until the turn ends. That's why the skill asks its questions in a dialog, not in the chat.
- Bash stays on for `git diff` and the tests. If any file changes between the plan and the end, the review can't be finished. Files that git ignores are not checked.

## False positives

Before the report, a fresh subagent tries to disprove every critical finding. If a wrong one still gets through, ignore it. A later review may raise it again.

## What a review covers

- Everything that isn't on `main`, committed or not.
- Local edits that won't be in the PR? Commit the rest, then run `/pr-self-review committed`. Typecheck and tests still run with those edits, so stash them if they touch the same code.
- Run it again after any later change, including a merge or rebase that brings in new code from `main`.

## Files

- `SKILL.md`: the review steps and severity levels.
- `scripts/skill-map.mjs`: which skills apply to which files, and which files are generated. Add every new skill here.
- `scripts/review.mjs`: plans the review and finds mismatched shared copies, edited old migrations and secret files. At the end, it checks that no skill was skipped, no file changed, and every finding is on a changed line.

## Limits

- The result is advice. Nothing stops a push, a PR or a merge after a critical finding. A real block needs a required check in CI on GitHub.
- The script checks that Claude lists every required skill. It can't prove how well each was applied.

## Sources

- [pr-self-review in ai-agentic-engineering-neo/dev-digest](https://github.com/ai-agentic-engineering-neo/dev-digest/tree/lesson-2-lab/skills/.claude/skills/pr-self-review)
  - We took: the second look at critical findings, one reviewer per side for large diffs, skipping generated files, and the check of the shared copies.
  - Ours differs: it is manual and read-only, and a script picks the skills and checks that none is left out.

## Changelog

Change the version here and in `SKILL.md` together.

- **1.0.0** (2026-12-20): first version.
