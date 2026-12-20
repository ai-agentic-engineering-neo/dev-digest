---
name: pr-self-review
description: "Reviews all local changes, committed or not, against the project's skills before a GitHub PR is opened, and says whether they are ready. A critical finding means they are not. Read-only: it reports findings and never changes code. Runs only when the user types /pr-self-review."
argument-hint: "[committed]"
disable-model-invocation: true
disallowed-tools: Edit, Write, NotebookEdit
metadata:
  version: "1.0.0"
---

# PR Self Review

Review the local changes with the same skills that guide writing them. With one critical finding, the changes are not ready for a PR.

**This skill is read-only.** Read the diff and the code around it, run the checks, and report. Never change, create, format, stage or commit a file, also not through Bash.

This includes `INSIGHTS.md`: during a review, don't record insights as the root `AGENTS.md` asks, but suggest them in the report.

- Which skills apply to which files: [scripts/skill-map.mjs](scripts/skill-map.mjs)
- What a review covers, and its limits: [README.md](README.md)

Ask questions only with the `AskUserQuestion` tool, never as a chat message. A chat reply starts a new turn, and the editing tools are turned off only until then.

## Steps

1. **Plan.** From the repo root, run the command below. It prints the snapshot id, the diff command, and the skills each file needs.

   ```sh
   node .claude/skills/pr-self-review/scripts/review.mjs plan
   ```

   - No changed files: say so and stop.
   - The user passed `committed`: add `--committed` to the command. It leaves out local edits that aren't committed. For files the plan lists as left out, read the committed version with `git show HEAD:<file>`.
   - Files listed as not committed that don't look meant for the PR: ask whether to review only the commits. Otherwise the review covers more than the PR.
   - Skills missing from `skill-map.mjs`: read their descriptions, apply the ones that fit this diff, and propose a line for the map.
2. **Run the checks** of each changed package:

   | Changed | Run |
   |---|---|
   | `client/` | `pnpm typecheck && pnpm test` |
   | `server/` | `pnpm typecheck && pnpm check:layers && pnpm exec vitest run --exclude '**/*.it.test.ts'` |
   | `reviewer-core/` | `npm run typecheck && npm test`, and the `server/` row |
   | `server/src/vendor/shared/` | the `server/` row and the `reviewer-core/` row |
   | `e2e/` | `npm run typecheck` |

   - Skip a package where only Markdown files changed.
   - A check can't run, e.g. packages aren't installed: that says nothing about the changes. Report what is missing and the command that fixes it, and stop.
   - A check fails: report it and stop. The changes are not ready for a PR.
   - It fails in code this diff doesn't affect: say so, and ask whether to continue.
3. **Read the diff** with the printed `git diff` command. It leaves out generated and secret files. Open the surrounding code when the diff alone isn't enough.
4. **Apply every required skill.** Don't review from memory.
   - For each skill:
     - read its `SKILL.md` in full, and its linked files when a rule needs detail
     - check each file the plan lists for it
   - More than 10 files need a skill, in both `client/` and the backend: start two `Explore` subagents in parallel, one per side. Otherwise review them yourself.
     - Give each one the diff command, its files with their skills, and the Severity section below.
     - Add the `AGENTS.md` and `INSIGHTS.md` of its packages, and the list in step 5, to check for its side.
     - Tell it to read each `SKILL.md` in full and change nothing.
     - It returns findings as severity, skill, file, line, problem and fix.
   - Files that need less:
     - "no skill", docs: check that paths, commands and claims match the code
     - "no skill", other files: look for mistakes and secrets
     - "generated, skip": don't read them
   - The list of known layer violations got longer without a new rule in `layer-rules.cjs`: that's a warning.
5. **Check the repo rules** in the root `AGENTS.md`, and the `AGENTS.md` and `INSIGHTS.md` of each changed package. Easy to miss:
   - [ ] New behavior has tests
   - [ ] Text the user sees is in `client/messages/en/`, not in the component
   - [ ] A `@devdigest/shared` change is in both copies: see what the plan lists as not matching
   - [ ] A schema change has a new migration, and existing ones are untouched: see what the plan lists
   - [ ] Changed behavior is also updated in `specs/` and `docs/`
6. **Verify each finding.** Open the file and line, and name what goes wrong and when. Drop what you can't confirm.
   - Critical findings get a second opinion: start one fresh `Explore` subagent for all of them. Give it only the findings and the diff command, and ask it to disprove each one from the code.
     - Disproved: drop it.
     - Can't be confirmed: make it a warning.
     - List both under "Changed after a second look" in the report.
7. **Finish**, also when there are no findings. The script refuses when a required skill is missing, a file changed during the review, or a finding is not on a changed line. Otherwise it says READY or NOT READY:

   ```sh
   node .claude/skills/pr-self-review/scripts/review.mjs finish <snapshot> <<'JSON'
   {
     "reviewedSkills": ["onion-architecture", "security"],
     "findings": [
       { "severity": "critical", "skill": "security", "file": "server/src/app.ts", "line": 42, "title": "Origin guard no longer runs for POST" }
     ]
   }
   JSON
   ```

   - List only skills you applied in step 4.
   - Point each finding to a changed line, or one next to it.
     - Something is missing, such as a test or the second shared copy: use the changed code that needs it.
     - It was there before this diff: leave it out.
   - For a problem outside the skills, use `"skill": "repo-rules"`.
8. **Report** in the format below.

## Severity

| Level | Meaning | Ready for a PR |
|---|---|---|
| `critical` | Once merged, it causes a security breach, data loss, wrong results, a crash or a broken contract | no |
| `warning` | A real problem that can wait: a missed edge case, code in the wrong place, a maintenance risk | yes |
| `suggestion` | A small improvement | yes |

- Always critical:
  - a committed secret, or a secret file the plan lists
  - an edited migration that is already on `main`
  - a wider CORS, bind address or Docker port that the user didn't ask for
  - a `@devdigest/shared` contract changed in only one copy
  - a route that uses `body`, `query` or `params` without a zod schema
  - a React hook called in a condition or loop, or with dependencies that cause stale data or an endless loop
- The second look in step 6 also applies to these.
- Use this table, not the labels inside other skills. Some mark whole topics as CRITICAL, such as "Over-Engineering" in `react-best-practices`.
- Something that only might go wrong is at most a warning.
- Report only what this diff adds or makes worse.

## Report

```text
PR self review: NOT READY (1 critical, 2 warnings)

Critical
- server/src/app.ts:42 Origin guard no longer runs for POST (security)
  Why: any website can call the local API. Fix: register the guard before the routes.

Warnings
- ...

Changed after a second look
- client/src/lib/api.ts:20 critical to warning: no caller found that sends an empty id
- server/src/app.ts:60 dropped: the missing check exists in the caller

Skills applied: onion-architecture (3 files), security (3 files)
Checks: server typecheck passed, layers passed, unit tests passed
Not run: integration tests. They need Docker: cd server && pnpm exec vitest run .it.test
```

- Leave out sections that are empty.
- First line:
  - no critical findings: `PR self review: READY (2 warnings)` or `READY (no findings)`
  - a check failed: `PR self review: NOT READY (server tests failed)`, then the error
  - a check couldn't run: `PR self review: NOT FINISHED (server packages aren't installed)`, then the command
- Extra lines, when they apply:
  - local edits were left out: `Checks ran with uncommitted edits in: <files>`
  - `server/src/db/`, a repository or a `*.it.test.ts` file changed: the "Not run" line
  - you learned something worth keeping: `Worth recording: <insight>`
- End with the report. Fixing is a separate request from the user.
- After a fix, the user runs the skill again. If the old snapshot id is known:
  - steps 3 to 5 cover only `git diff <old snapshot> <new snapshot>`
  - keep the old findings that still apply
  - count the skills applied in the earlier review

## Never

- Lower a severity, or leave out a finding, to get a pass. Only the second look in step 6 may do that.
- Push or open the PR as part of the review.
