---
name: pr-self-review
disable-model-invocation: true
description: Reviews all local changes (commits vs main, staged, unstaged, untracked) before a pull request is opened. Runs the project's typecheck/tests for the touched packages, then applies every project skill whose scope matches the changed files (UI skills on client files, backend skills on server files) and records a PASS/FAIL verdict. Any confirmed CRITICAL finding on a changed line, or a failing check, fails the review, and a hook then blocks `gh pr create` and `gh pr merge`. Use before opening a PR, when a hook says the self-review is missing or stale, or when the user says /pr-self-review, "self review", "перевір зміни перед PR".
---

# PR self-review

Everything deterministic is done by `scripts/pr-self-review.mjs` (referred to as `prsr` below). Run it from the repo root:
`node .claude/skills/pr-self-review/scripts/pr-self-review.mjs <command>`.
Your job is the review itself. Leave diff collection, line mapping, verdict and hashing to the script.

## Steps

0. **Commit first** if you are about to open a PR. The gate refuses a dirty tree, because a PR ships only commits. A review of uncommitted work is fine as a check, but its verdict can't open a PR.
1. **Collect.** Run `git fetch -q origin main`, then `prsr collect`. It prints JSON:
   - `plan`: skill → changed files, each with `changed_lines` (`[start, end]` ranges, or `"all"` for new files);
   - `checks`: the commands that will run;
   - `unmapped_skills`, `missing_skills`, `warnings`.

   Show the user a short table (skill → number of files) and list every `unmapped_skills` and `warnings` entry. Don't skip any of them.
2. **Read context.** Read `<module>/INSIGHTS.md` for every module the diff touches (`server`, `client`, `reviewer-core`, `e2e`). Pass the relevant entries to the reviewers, so they don't flag decisions the team made on purpose.
3. **Checks.** Run `prsr checks`. It runs the typecheck and unit tests that CI runs for the touched packages and stores the results. A failing check fails the review on its own. If one fails only because `node_modules` is missing, tell the user which package to install. Don't install it yourself.
4. **Review.** Launch one `general-purpose` subagent per `plan` entry, all in parallel. If an entry has more than 25 files, split it into batches of 25. Use the reviewer prompt below.
5. **Verify CRITICALs.** For each CRITICAL finding, launch a fresh subagent. Give it only the finding, the file and the diff, not the first reviewer's reasoning. Ask it: *"Is this a real defect that will happen on a reachable path? Answer CONFIRMED or REJECTED with one sentence of evidence."* Set `"verified": true` or `false` on the finding. Keep rejected findings in the list; the script does not let them block.
6. **Record.** Put **every** finding the subagents returned into one file: `{"findings": [...]}` at `$(git rev-parse --absolute-git-dir)/pr-self-review.findings.json`. The file lives in the git dir because a file in the tree would change the diff. Then run `prsr record <that file>`. Do not drop, merge away or downgrade findings. The script marks findings outside the changed lines and waived lines as non-blocking by itself.
7. **Report.** Print the summary that `record` produced.
   - **FAIL:** say plainly that `gh pr create` / `gh pr merge` stay blocked until the blocking items are fixed and the review is re-run. Offer to fix them, but don't fix anything unless asked.
   - **PASS:** offer the summary as the "Self-review" section of the PR body.

## Reviewer subagent prompt

> You review a local change against ONE skill: `<skill>`. Read `<skill_dir>/SKILL.md` and the reference files it points to (for example `checklists.md` or `examples.md`) that are relevant to these files. Changed files and their changed line ranges: `<files with changed_lines>`. Run `git diff <base> -- <files>` and read each full file for context. Do not edit anything.
> Module insights to respect: `<relevant INSIGHTS.md entries>`.
> Report only problems that this skill's rules cover and that sit on or are directly caused by the changed lines. Every finding needs a real `file` and `line` in the current file. A finding you can't point to a line for doesn't count.
> Return only a JSON array: `[{"skill": "<skill>", "file": "...", "line": 12, "severity": "CRITICAL|WARNING|SUGGESTION", "title": "...", "rationale": "what breaks, for whom, when", "rule": "the skill rule it violates"}]`. Return `[]` if there are none.

## Severity

- **CRITICAL** (blocks): it will break for users or in prod. That means a correctness bug on a reachable path; a security hole (injection, leaked secret, missing authz, unsafe HTML); data loss or corruption; a migration that fails on existing data; a broken contract between packages (changed API or Zod shape with no matching change on the other side).
- **WARNING:** a real problem that doesn't break things now. For example: missing error handling at a boundary, an N+1 query or render loop, or a skill rule broken with a concrete consequence.
- **SUGGESTION:** readability, a nicer pattern, naming.

"Doesn't follow a best practice" on its own is never CRITICAL. `typescript-expert` findings are at most WARNING unless the type error is a runtime bug.

## Rules

- `self-review-ignore: <reason>` on the line or on the line above waives a finding. **Only the user adds these.** Never add one yourself, and never suggest one as the fix for a CRITICAL.
- Never edit `pr-self-review*.json` in the git dir by hand, and never work around the hook (`--no-verify`, calling the GitHub API directly, and so on).
- `gh pr merge` is guarded against the **current checkout**. To merge another PR, check out its branch and run this review there.
- An `unmapped_skills` entry means a skill exists that the script doesn't know about. Tell the user, and suggest adding it to `SKILL_MAP` in the script. That map (path regexes and content regexes per skill) is the single place the skill-to-file mapping lives.

## Enforcement

`.claude/settings.json` registers `prsr hook` as a PreToolUse hook on Bash. For `gh pr create`, `gh pr new` and `gh pr merge` it requires a clean working tree and a PASS verdict whose `diff_hash` matches the current changes. Any edit made after the review makes the verdict stale. It fails closed: if it can't verify, it blocks. It only matches `gh` in command position, so a heredoc or `$(...)` line that starts with that command can trip it. In that case, put the text in a file. This guards PRs that Claude opens or merges. Merges made in the GitHub UI are only blocked if the repo has branch protection with a required check.

Self-test: `node --test .claude/skills/pr-self-review/scripts/pr-self-review.test.mjs`.
