---
name: pr-self-review
description: "Reviews all local changes, committed or not, against the project's skills before a GitHub PR is opened, and blocks the push when it finds a critical issue. Read-only: it reports findings and never changes code. Runs only when the user types /pr-self-review."
argument-hint: "[committed]"
disable-model-invocation: true
disallowed-tools: Edit, Write, NotebookEdit
metadata:
  version: "1.0.0"
---

# PR Self Review

Review the local changes with the same skills that guide writing them. One critical finding blocks pushing the branch until a later review is clean.

**This skill is read-only.** Read the diff and the code around it, run the checks, and report. Never change, create, format, stage or commit a file, also not through Bash.

- Which skills apply to which files: [scripts/skill-map.mjs](scripts/skill-map.mjs)
- How the block works and how to enable it: [README.md](README.md)

## Steps

1. **Plan.** From the repo root, run the command below. It prints the snapshot id, the diff command, and the skills each file needs.

   ```sh
   node .claude/skills/pr-self-review/scripts/review-gate.mjs plan
   ```

   - No changed files: say so and stop.
   - The user passed `committed`: add `--committed` to the command. It leaves out local edits that aren't committed.
   - Files listed as not committed that don't look meant for the PR: ask whether to review only the commits. Otherwise the saved review won't match what gets pushed.
   - Skills missing from `skill-map.mjs`: read their descriptions, apply the ones that fit this diff, and propose a line for the map.
2. **Run the checks** of each changed package:

   | Changed | Run |
   |---|---|
   | `client/` | `pnpm typecheck && pnpm test` |
   | `server/` | `pnpm typecheck && pnpm check:layers && pnpm exec vitest run --exclude '**/*.it.test.ts'` |
   | `reviewer-core/` | `npm run typecheck && npm test`, and the `server/` row |
   | `e2e/` | `npm run typecheck` |

   - A check fails: report it and stop. Nothing is recorded, so the branch is not ready for a PR.
   - It fails in code this diff doesn't affect: say so, and ask whether to continue.
3. **Read the diff** with the printed `git diff` command. Open the surrounding code when the diff alone isn't enough.
4. **Apply every required skill.** For each one, read its `SKILL.md` in full, then check each file the plan lists for it. Open its linked files when a rule needs detail. Don't review from memory.
5. **Check the repo rules** in the root `AGENTS.md`, and the `AGENTS.md` and `INSIGHTS.md` of each changed package. Easy to miss:
   - [ ] New behavior has tests
   - [ ] Text the user sees is in `client/messages/en/`, not in the component
   - [ ] A `@devdigest/shared` change is in both copies
   - [ ] A schema change has a new migration, and existing ones are untouched
   - [ ] Changed behavior is also updated in `specs/` and `docs/`
6. **Verify each finding.** Open the file and line, and name what goes wrong and when. Drop what you can't confirm, and what the plan lists as dismissed, unless that code has changed since.
7. **Record the result**, also when there are no findings:

   ```sh
   node .claude/skills/pr-self-review/scripts/review-gate.mjs record <snapshot> <<'JSON'
   {
     "reviewedSkills": ["onion-architecture", "security"],
     "findings": [
       { "severity": "critical", "skill": "security", "file": "server/src/app.ts", "line": 42, "title": "Origin guard no longer runs for POST" }
     ]
   }
   JSON
   ```

   - List only skills you applied in step 4.
   - For a problem outside the skills, use `"skill": "repo-rules"`.
8. **Report** in the format below.

## Severity

| Level | Meaning | Blocks |
|---|---|---|
| `critical` | Once merged, it causes a security breach, data loss, wrong results, a crash or a broken contract | yes |
| `warning` | A real problem that can wait: a missed edge case, code in the wrong place, a maintenance risk | no |
| `suggestion` | A small improvement | no |

- Always critical:
  - a committed secret or `.env` file
  - an edited migration that is already on `main`
  - a wider CORS, bind address or Docker port that the user didn't ask for
- Use this table, not the labels inside other skills. Some mark whole topics as CRITICAL, such as "Over-Engineering" in `react-best-practices`.
- Something that only might go wrong is at most a warning.
- Report only what this diff adds or makes worse.

## Report

```text
PR self review: BLOCKED (1 critical, 2 warnings)

Critical
- server/src/app.ts:42 Origin guard no longer runs for POST (security)
  Why: any website can call the local API. Fix: register the guard before the routes.

Warnings
- ...

Skills applied: onion-architecture (3 files), security (3 files)
Checks: server typecheck passed, layers passed, unit tests passed
Not run: integration tests. They need Docker: cd server && pnpm exec vitest run .it.test
```

- Show the "Not run" line when the diff changes `server/src/db/`, a repository or a `*.it.test.ts` file.
- When blocked, include the `dismiss` command that `record` printed, so the user can run it for a false positive.
- End with the report. Fixing is a separate request from the user.
- After a fix, the user runs the skill again. If the old snapshot id is known, read only `git diff <old snapshot> <new snapshot>` in step 3, and keep the old findings that still apply.

## Never

- Run `dismiss`, push with `--no-verify`, or edit a saved result. Only the user does that.
- Lower a severity, or leave out a finding, to get a pass.
- Push or open the PR as part of the review.
