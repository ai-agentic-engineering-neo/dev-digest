---
name: pr-self-review
disable-model-invocation: true
description: Pre-PR self-review gate for the DevDigest repo. Reviews ALL local changes of the branch (commits since origin/main + staged + unstaged + untracked), routes each changed file to the repo skills that own it, runs the blocking reviewers (backend: onion-architecture, drizzle-orm-patterns, postgresql-table-design; security) next to deterministic checks, adds the UI and style reviewers with --deep, and blocks opening or merging the PR while any critical finding remains. Use it when the pr-self-review hook blocks a push or PR, and whenever the user asks to self-review, pre-review, check or "look over" their changes/diff/branch before a PR, asks "is this ready for a PR / ready to merge", or types /pr-self-review. Not for reviewing someone else's PR on GitHub by number (use /code-review) and not for a single-skill question like "where should this file go".
compatibility: Node >= 22, git, Agent tool for parallel reviewers; gh CLI (authenticated) only for the GitHub commit status.
metadata:
  version: "2.0.0"
  updated: "2026-11-29"
  owner: "repo tooling (.claude/skills)"
  sources: "references/routing.json; references/severity.md; config.json; .claude/settings.json (hooks)"
  hooks: "PreToolUse + PostToolUse on Bash → scripts/gate.mjs"
  state: ".claude/pr-self-review/ (git-ignored)"
---

# PR self-review

Checks the branch the way a strict teammate would before the PR exists, using the skills this repo
already has as the reviewers. Each skill only reviews the files it owns, so a UI change never gets
a lecture about onion rings and a backend change never gets React advice. **Critical findings block
the PR** through a hook and, after a push, a GitHub commit status.

Why the design looks like this:
- **The verdict comes from code.** `finalize.mjs` and the gate compute it from the findings. The
  model reviews; it does not decide whether the gate opens.
- **The gate judges content, not commits.** A file reviewed once stays reviewed (by blob id), so a
  commit, a revert or a docs edit does not ask for another run.
- **Tokens go where a critical is likely.** Reviewer agents are expensive (about 60k tokens each
  before reading any code), so only the blocking skills run by default and small safe edits need none.
- **Criticals must survive three filters**: a strict bar (`references/severity.md`), automatic
  demotion of criticals that are not on changed lines or not high-confidence, and an independent
  verifier agent. A false critical blocks real work, and once people stop trusting a gate they
  route around it.
- **Missing results are never a pass.** A crashed reviewer, a check that can't run, or an
  unverified critical makes the verdict `incomplete`.

## Workflow

All scripts live in `.claude/skills/pr-self-review/scripts/` and run from anywhere in the repo.

### 1. Prepare

```bash
node .claude/skills/pr-self-review/scripts/prepare.mjs
```

Options: `--base <ref>` (default `origin/main`; fetch first if it may be stale), `--quick` (checks only),
`--deep` (also the non-blocking reviewers; pass it only when the user asks for it),
`--typecheck` (adds `typecheck` of touched packages), `--no-cache`, `--model <haiku|sonnet|opus>`
(one model for every reviewer and verifier, for a cheap test run or a deliberately strong one).

It collects every change of the branch, routes files to skills by `references/routing.json`, runs
the deterministic checks (secrets and `.env` files, already-applied migrations, the two
`vendor/shared` copies, `check-layers.mjs` for `server/`, `architecture.test.ts` for `client/`,
CLAUDE.md length), reuses cached findings for files unchanged since the last run, and writes one
reviewer prompt per group to `.claude/pr-self-review/run/prompts/`. Blocking skills
(`"tier": "blocking"` in routing.json) share one reviewer per `area` (`backend`, `security`); the
rest are listed as `not run` unless `--deep` is passed. Pass the user's arguments through. Read its
output: it lists the groups, check failures and warnings (for example an unrouted skill).

### 2. Run the reviewers in parallel

For every group listed, call the Agent tool once, **all in one message** so they run at the same
time. `subagent_type: general-purpose`, `model` = the `[model …]` prepare printed for that group
(per-skill `model` in `routing.json`; a shared reviewer takes the strongest), prompt:

> You are a read-only reviewer: skip the repo's start/end-of-task skills (engineering-insights).
> Read `<promptPath>` and follow it exactly.

(The first line matters: the reviewer sees CLAUDE.md before it opens the prompt file, and in a test
run one Haiku reviewer ran engineering-insights first, wasting tokens.)

Each reviewer writes its JSON to the `findingsPath` named in the prompt. Don't paste diffs or skill
text into the prompt: the prompt file already tells the agent what to read, which keeps your own
context small. With `--quick`, or when prepare lists no groups, skip this step.

### 3. Verify criticals

```bash
node .claude/skills/pr-self-review/scripts/finalize.mjs --verify-prompts
```

It lists each model-reported critical that still stands after grounding (check-script findings are
deterministic and skip this). For each, spawn a verifier agent (`model` as printed, default `models.verify`, all
in one message) with "Read `<prompt>` and follow it exactly". Skip if it prints none.

### 4. Finalize

```bash
node .claude/skills/pr-self-review/scripts/finalize.mjs
```

Exit 0 = pass, 1 = blocked, 3 = incomplete. It writes `.claude/pr-self-review/report.md`,
`pr-body.md` (a summary to paste into the PR description) and `last-run.json`, which the gate reads.
Then, if the branch is already pushed, publish the verdict:

```bash
node .claude/skills/pr-self-review/scripts/post-status.mjs
```

### 5. Report to the user

Lead with the verdict. Then list every critical (file:line, what breaks, the fix), then high
findings, then counts for the rest. Point to `report.md` for the full list. Keep the order and
wording of the report; don't re-judge severities in chat.

- **Pass**: say so and say the PR can be opened. Uncommitted changes that were reviewed only need
  to be committed; no new run. Name the skills that were not run (`--deep`).
- **Blocked**: don't open the PR. Offer to fix the criticals. After fixing, run the workflow
  again: only changed files are re-reviewed.
- **Incomplete**: name what is missing (from finalize's output) and fix the cause, for example
  `pnpm install` in `client/` when the guard test couldn't run, or re-run a reviewer that failed.

## The gate

`.claude/settings.json` runs `scripts/gate.mjs` before and after every Bash call. It matches only
`gh pr create|ready|merge` and `git push`; everything else passes at once. It judges what HEAD
carries against `config.base` (the dirty tree does not matter) and spends no tokens:

1. runs the deterministic checks again (the layer checker and the client guard test read the working
   tree);
2. takes reviewer criticals from the cache for files whose content is the reviewed one;
3. counts the files owned by a blocking skill whose content was never reviewed.

| Command | Blocked when |
|---|---|
| `git push` | a check fails with a critical or cannot run, or HEAD carries an unwaived critical |
| `gh pr create`, `gh pr ready`, `gh pr merge` | the same, or the unreviewed change is not small |

**Small** (`config.json → smallChange`): at most `maxFiles` files and `maxLines` changed lines since
their last review (so small edits add up), no `riskyPaths`, and no file that had a critical. It
passes with a warning naming the files. A `git commit|merge|rebase|pull…` chained in the same command
is refused, because the gate can only see the HEAD that exists before the command.

A blocked command returns the reason to you; act on it. After a successful `git push`, the hook posts
the gate's verdict as the commit status `devdigest/self-review`. The status is what stops the
**Merge** button on GitHub, but only once the user has made it a required check in the branch
protection rule for `main`. That is the user's own GitHub setting: tell them where it is (Settings →
Branches → rule for `main` → Require status checks → `devdigest/self-review`), and don't change it.

`config.json → mode`: `enforce` blocks, `shadow` only warns (use it while tuning routing or
severities, to measure false criticals without blocking anyone), `off` disables the gate. The mode
is the user's decision: never switch it, or edit the gate, to get past a block.

## Exceptions

- **Inline ignore** (high/medium/low only): a comment on the line or up to two lines above,
  with a reason: `// self-review-ignore(<rule-or-key>): <reason>`. It shows in the report and in
  `pr-body.md`, so reviewers on GitHub see it.
- **Waivers** (critical): only the user can waive a critical, by saying so in chat for that
  specific finding. Then add `{ "key": "<key>", "reason": "<their words>", "approvedAt": "<date>" }`
  to `.claude/pr-self-review/waivers.json` and re-run finalize (the gate reads the same file). Never add a waiver because a
  finding looks wrong to you: re-run the verifier, or explain why to the user and let them decide.

## Maintaining the routing

`references/routing.json` maps globs (and optional `contentMatch` regexes on added lines) to
skills. When a skill is added to `.claude/skills/`, prepare warns until it is listed under
`skills` or `notReviewers`. Keep each rule narrow: a reviewer that sees irrelevant files produces
noise findings. Rejected criticals are appended to `.claude/pr-self-review/feedback.jsonl`; a
skill/rule that shows up there often needs a tighter routing rule or a clearer severity example.

## Files

- `scripts/prepare.mjs`, `scripts/finalize.mjs`: the workflow (steps 1, 3, 4).
- `scripts/gate.mjs`: the hook. `scripts/post-status.mjs`: GitHub commit status (`--dry-run` prints the call).
- `scripts/lib.mjs`: git state, glob routing, finding keys, coverage and the gate decision.
  `scripts/evaluate.mjs`: applies it to HEAD. `scripts/checks.mjs`: the deterministic checks. Tests: `node --test .claude/skills/pr-self-review/scripts/pr-self-review.test.mjs`.
- `references/routing.json`, `references/severity.md`, `references/reviewer-prompt.md`,
  `references/verifier-prompt.md`, `references/finding.schema.json`.
- `config.json`: mode, base, chunk size, models, small-change limits, status context.
- `evals/`: regression cases for `claude plugin eval`; `evals/trigger-evals.json`: trigger set.
