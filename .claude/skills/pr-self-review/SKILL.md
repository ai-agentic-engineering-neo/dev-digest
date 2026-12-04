---
name: pr-self-review
description: "Local pre-PR review gate for DevDigest. Runs the repo's own skills on the local changes (committed, staged, unstaged and untracked, against merge-base with main): UI skills (frontend-ui-architecture, react, next, testing) on client files, backend skills (onion-architecture, fastify, drizzle, postgres, zod, security) on server and reviewer-core files, plus typecheck, lint, lint:arch, migration and shared-contract checks. One critical finding gives a BLOCK verdict, and a hook then refuses `gh pr create`, `gh pr ready`, `gh pr merge` and `git push`. Use before opening or updating a pull request, before /ship, when the user says \"self-review\", \"review my changes\", \"check my diff before PR\", \"is this ready for a PR\", or when the pr-self-review gate blocked a command. Options: --with-tests, --with <skill>, --only <skill>, --base <ref>. Not for reviewing someone else's PR on GitHub (use code-review)."
disable-model-invocation: true
metadata:
  version: "0.1.0"
  updated: "2026-12-02"
---

# PR Self-Review

Review the local changes with the skills this repo already has, before a pull request exists.
Every skill runs only on the files it covers, which `references/skill-map.json` defines.
One **critical** finding means **BLOCK**. Until the code changes and the review passes again,
the PreToolUse hook refuses `gh pr create`, `gh pr ready`, `gh pr merge` and `git push`.

`$S` below means `node .claude/skills/pr-self-review/scripts/self-review.mjs`. Run it from the repo root.

## Hard rules

- **Never override a BLOCK on your own.** `override` is the user's decision: run it only when
  the user explicitly asks in this conversation, with their reason.
- Never edit files under `.devdigest/self-review/verdicts/` or `checks.json` by hand.
  Never write findings for a batch you did not review.
- The review changes no code. Fix only after the verdict, and only if the user wants fixes.
- Review only what the change introduced. Old problems in untouched lines are not findings.

## Workflow

1. **Collect and route.**
   Run `git fetch origin main --quiet` (skip it when offline), then `$S collect [--base <ref>] [--with <skill>] [--only <skill>]`.
   - It prints a skill → files → batches table and writes `.devdigest/self-review/run/plan.json`.
   - Exit code 2 with "skills not in skill-map.json" means a new skill was added. Stop and tell
     the user to add a route for it, or to list it under `excludedSkills`. Do not guess.
   - No batches and no changes means there is nothing to review. Say so and stop.

2. **Start the deterministic checks in the background.**
   Run `$S checks [--with-tests]` with `run_in_background`.
   - They cover typecheck, `lint:arch` and eslint on the changed files of each touched package,
     the shared-contracts sync, and edits to existing migrations.
   - A failure is critical.

3. **Review each batch with one subagent.** Read `plan.json` → `batches`. Launch every batch in
   **one message** (parallel Agent calls, `subagent_type: general-purpose`, `model` set to
   the batch's `model`) with this prompt:

   > You are a code reviewer for the DevDigest repo. Your rulebook is one skill.
   > 1. Read the batch file `<payload>`. It names the skill, the files and changed lines, and holds the diff.
   > 2. Read the skill's SKILL.md in full. Open its reference files only when a file in the batch needs them.
   > 3. Read every listed file in full, because the diff alone hides context. When a changed
   >    export may break callers, search for its usages.
   > 4. Report only violations of this skill's rules, or real bugs in this skill's domain, on
   >    the changed lines or caused by the change. Skip old problems in untouched code and
   >    anything typecheck or eslint would already report.
   > 5. Grade severity with `.claude/skills/pr-self-review/references/severity-rubric.md`.
   >    The skill's own CRITICAL/HIGH labels are hints only. Use critical only for a concrete
   >    failure you can point at.
   > 6. Write JSON in the format of `.claude/skills/pr-self-review/references/finding-schema.md` to `<output>`.
   >    Use the new-file line number and copy the evidence verbatim. Write `{"findings": []}` if
   >    there is nothing. Change no other file.
   > 7. Reply with one line: `<batch id>: N findings (c critical, m major, n minor)`.

   If a subagent fails or writes no file, launch it once more. If it fails again, stop and report it.
   Never fill in its output yourself.

4. **Check every critical yourself.** Before the verdict, open each critical finding's
   `file:line` and confirm the problem is real and meets the rubric's critical bar.
   - If it is real but not critical, change its `severity` to `major` in the batch output and
     add `"note": "downgraded by main agent: <why>"`.
   - If it is not real, remove it from the batch output.
   - Never upgrade a finding, and never change check findings.

5. **Verdict.** Wait for the background checks, then run `$S verdict`.
   - It validates all outputs, drops findings outside the changed lines, writes the verdict
     (keyed by the diff hash), and prints the report.
   - The report is also saved to `.devdigest/self-review/run/report.md`.
   - "files changed since collect" means you or the user edited code during the review.
     Start again from step 1.

6. **Report to the user.**
   - Start with the verdict.
   - List every critical in full (`file:line`, why, fix), then the majors.
   - Give the minor count and a one-line coverage summary (skills × files, files no skill covered).
   - On **BLOCK**: say that PR creation and push are blocked until the criticals are fixed,
     and offer to fix them. After fixes, run the whole workflow again.
   - On **PASS** before opening a PR: the gate is open.

## Commands

| Command | What it does |
|---|---|
| `$S collect [--base <ref>] [--with a,b] [--only a,b]` | snapshot the changes, route them, write the batch files. `--with typescript-expert` turns on the opt-in skill |
| `$S checks [--with-tests] [--no-toolchain]` | deterministic checks. `--with-tests` adds unit tests (server: without `*.it.test.ts`) |
| `$S verdict` | builds the verdict and the report |
| `$S status` / `$S gate` | gate state for the current diff (`gate` exits 1 when closed) |
| `$S override "<reason>"` | **only on the user's explicit request**: accept a BLOCK for this exact diff |

## Files

| File | Read when |
|---|---|
| [references/skill-map.json](references/skill-map.json) | which skill runs on which files, batch limits, models. Edit it when you add a skill |
| [references/severity-rubric.md](references/severity-rubric.md) | grading findings (passed to every subagent) |
| [references/finding-schema.md](references/finding-schema.md) | the JSON each batch writes |
| [README.md](README.md) | design, decisions, how the gate works, roadmap |
