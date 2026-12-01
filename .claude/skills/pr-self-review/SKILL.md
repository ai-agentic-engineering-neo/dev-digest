---
name: pr-self-review
description: "Local pre-PR review gate for DevDigest. Reviews all open local changes (commits on the branch, staged, unstaged and untracked files vs origin/main) before a pull request is opened: routes every changed file to the project skills that own it (onion-architecture, fastify, drizzle, postgres for server/; frontend-ui-architecture, react, next for client/; zod, security, typescript across both), runs typecheck/tests/lint:arch, contract-drift, secrets and migration checks, checks the change against its spec in <module>/specs, verifies every CRITICAL with an independent agent, and blocks `gh pr create`/`gh pr merge` (and the GitHub merge via the `pr-self-review` commit status) while any unwaived CRITICAL remains. Use it before opening a PR or running /ship, whenever the user asks to self-review, check, or vet their changes before a PR (e.g. 'review my changes before the PR', 'перевір зміни перед PR', 'self review'), and immediately when the pr-self-review hook blocks a gh pr command. Args: auto (default) | quick | full | --plan."
metadata:
  version: "1.0.0"
  updated: "2026-11-29"
  scope: "whole repo (orchestrates the other skills)"
---

# PR self review

Reviews local changes the way a strict teammate would, with the project's own skills, before anyone else sees
them. The scripts do everything deterministic (diff, routing, checks, ids, verdict, gate). You orchestrate the
LLM part: spawn the reviewer, spec and verifier subagents the scripts prepare, then report.

Scripts live in `.claude/skills/pr-self-review/scripts/` (below: `$S`). Run them from the repo root (or the
worktree root). State goes to `$(git rev-parse --git-path pr-self-review)`; nothing is written to the tree.

## Arguments

| Call | Does |
|---|---|
| `/pr-self-review` | `auto`: `quick` if the diff is ≤150 changed lines, otherwise `full` |
| `/pr-self-review quick` | checks + `security` + the module's architecture skill; no spec review, no verifier pass |
| `/pr-self-review full` | every routed skill, spec review, independent verification of each CRITICAL. **The gate accepts only this.** |
| `/pr-self-review --plan` | dry run: routing, specs, INSIGHTS, agent count and token estimate. Runs nothing else. |

When the review is for opening a PR (the user says so, you are about to run `gh pr create`/`/ship`, or the hook
blocked a gh command), use `full`.

## Workflow

### 1. Collect

```bash
node $S/collect.mjs <auto|quick|full>          # or: node $S/collect.mjs --plan  → show the output, stop
```

- Exit 3 = a skill dir is not in `routing.json`. Tell the user which one; add it to `routing.json` (as a reviewer
  with path globs, or `"review": false`) only if they agree, then rerun.
- "No changes vs base" → say so and stop.
- Read `run/plan.json` (path printed) for buckets, specs and paths.

### 2. Deterministic checks

```bash
node $S/checks.mjs
```

If it prints **FAIL FAST** (typecheck or tests fail): do not spawn reviewers. Run
`node $S/gate.mjs finalize --fail-fast`, show the failures, offer to fix them, and stop.

### 3. Reviewers and spec reviewers (parallel)

For every bucket and spec in the plan with `cached: false`, spawn one `general-purpose` subagent. Send them in a
single message (several Agent calls), at most `maxParallelAgents` (6) per message; send the rest in the next
message. Prompt each one with exactly:

> Read the file `<promptPath>` and follow its instructions exactly. Write your JSON result to `<outputPath>`.

When the bucket or spec has a `model` in the plan (set per skill in `routing.json`, `specModel` for specs), pass it
as the Agent call's `model`; when it is `null`, omit `model`. Each agent replies with one line; the JSON file is the
result, so do not ask for or relay more.

Do not add your own opinion of the code to the prompt: the prompt files already contain the skill, severity map,
INSIGHTS, diff and output schema. Cached buckets need no agent.

### 4. Merge and verify criticals

```bash
node $S/gate.mjs merge
```

It lists incomplete buckets (rerun that one agent once if its output is missing or invalid) and the CRITICAL
findings to verify (full mode). For each uncached one, spawn one `general-purpose` subagent in parallel (no
`model` override: verification runs on the session's model) with:

> Read the file `<promptPath>` and follow its instructions exactly. Write your JSON result to `<outputPath>`.

### 5. Finalize

```bash
node $S/gate.mjs finalize
```

Writes `result.json`, `report.md` and `pr-summary.md`, prints the verdict, and, when the reviewed tree equals a
pushed HEAD and `gh` is available, posts the `pr-self-review` commit status and refreshes the PR-body block.

### 6. Report to the user

- Verdict line, counts by severity, every CRITICAL in full (id, title, `file:line`, skill, why, fix), warnings
  grouped by skill (titles only), spec coverage, files no skill reviewed. Link `report.md`.
- **BLOCK**: offer to fix the criticals. After fixing, rerun the same mode; unchanged buckets come from the cache.
  If the user believes a CRITICAL is a false positive, tell them the waive command from the report; only they
  may run it (terminal, or `! node $S/waive.mjs <id> "<reason>"` in Claude Code). Never run it yourself.
- **INCOMPLETE**: say which reviewer failed; rerun it.
- **PASS** in `full` mode: the gate will allow `gh pr create`.

## Opening the PR

- When you create the PR (directly or via `/ship`), append the contents of `pr-summary.md` to the PR body.
  A PostToolUse hook keeps that block current after later pushes; it only edits text between the
  `<!-- pr-self-review:start -->` / `end` markers.
- If the PreToolUse hook blocks `gh pr create|merge|ready`, read its reasons (no review, stale, quick, BLOCK) and
  run this skill in `full` mode, then retry.

## Never

- Never run `waive.mjs`, never write `result.json`, `waivers.json`, `cache/`, `report.md` or `pr-summary.md`
  yourself, never post the `pr-self-review` status by hand. The hook refuses these; do not look for workarounds.
- Never downgrade, drop or reword a finding to get a PASS. Fix the code, or let the user decide on a waiver.
- Never skip the checks or the verifier pass in `full` mode to save time.

## Files

- [routing.json](routing.json): which skill reviews which paths; `ignore`, `skip`, spec globs, thresholds.
- [severity.md](severity.md): the severity map every reviewer and verifier applies.
- [reviewer-prompt.md](reviewer-prompt.md), [spec-prompt.md](spec-prompt.md), [verifier-prompt.md](verifier-prompt.md): subagent templates.
- [README.md](README.md): design decisions, GitHub branch-protection setup, limitations.
- Tests: `node --test ".claude/skills/pr-self-review/scripts/test/*.test.mjs"`.
