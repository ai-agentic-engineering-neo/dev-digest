# PR Self Review skill

**Version 1.0.0** (2026-12-20)

Reviews local changes with the project's skills and refuses the push when there is a critical finding.

## Enable the block

Once per clone:

```sh
git config core.hooksPath .githooks
```

## When it runs

- **The review** runs only when you type `/pr-self-review`. `disable-model-invocation: true` stops Claude from starting it.
- **The check** never starts a review, it only looks for a saved result:

  | | No review | Critical finding |
  |---|---|---|
  | Push of any branch except `main` | reminder, the push goes through | blocked |
  | Claude runs `gh pr create` | blocked | blocked |

## Read-only

- `disallowed-tools` turns off Claude's file editing tools during the review.
- Bash stays on for `git diff` and the tests. If any file changes between the plan and the end, the result is not saved.

## False positives

Run the `dismiss` command from the block message yourself, with a reason. Only that finding stops blocking, and later reviews show it as dismissed.

## Files

- `SKILL.md`: the review steps and severity levels.
- `scripts/skill-map.mjs`: which skills apply to which files. Add every new skill here.
- `scripts/review-gate.mjs`: plans the review, saves the result and checks it.
- `.githooks/pre-push`: blocks on critical findings, reminds when there is no review.
- `.claude/settings.json`: checks `gh pr create` when Claude runs it.

## How the block works

- A result belongs to the exact content of all files, not to a commit. You can review first and commit after.
- Local edits that won't be in the PR? Commit the rest, then run `/pr-self-review committed`.
- After a critical finding, the branch stays blocked until a later review is clean or you dismiss the finding. Changing the code is not enough.
- Any later change needs a new review before a PR, including a merge or rebase that brings in new code from `main`.
- Results are saved in `.git/pr-self-review/`, so they are never committed.

## Limits

- A push without a review gets only a reminder, so a PR opened in the browser can still be unreviewed.
- `git push --no-verify` skips the check, and a clone without the setup command has none.
- The script checks that Claude lists every required skill. It can't prove how well each was applied.
- It doesn't disable the Merge button on GitHub. That needs a required check in CI.

## Changelog

Change the version here and in `SKILL.md` together.

- **1.0.0** (2026-12-20): first version.
