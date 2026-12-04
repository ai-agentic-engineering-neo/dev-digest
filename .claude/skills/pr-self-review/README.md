# pr-self-review

**Version:** 0.1.0 (MVP) · **Updated:** 2026-12-02

This skill is a local review gate that runs before a pull request exists. It takes the local
changes and runs each of the repo's own skills only on the files that skill covers. It also
runs the same deterministic checks CI runs. One critical finding gives a **BLOCK**, and while
it stands, `gh pr create`, `gh pr ready`, `gh pr merge` and `git push` are refused.

## How it works

```
collect ──► plan.json + batches/*.md        (git: merge-base(HEAD, origin/main) → working tree + untracked)
   │                                         route files → skills with references/skill-map.json
   ├──► checks (background) ──► checks.json  typecheck · lint:arch · eslint on changed files ·
   │                                         shared-contracts sync · edits to existing migrations
   └──► 1 subagent per batch ──► findings/*.json   (skill = rulebook, severity-rubric = grading)
                    │
        main agent checks every critical
                    │
verdict ──► verdicts/<diff-hash>.json + report.md   BLOCK if ≥1 critical
                    │
PreToolUse hook / pre-push ──► gate: is there a PASS (or override) for the current diff hash?
```

- **Diff hash** = sha256(base + `git diff --binary <base>` + untracked files). Committing does
  not change it. Editing a file, or rebasing onto a newer main, makes the verdict stale.
- **Scope**: committed, staged, unstaged and untracked changes. That is everything the PR
  would contain, plus whatever is not committed yet.
- **State** lives in `.devdigest/self-review/` (git-ignored).

## Gate

| Who | How | Bypass |
|---|---|---|
| Claude Code | PreToolUse hook in `.claude/settings.json` (Bash: `gh pr create\|ready\|merge`, `git push`) | `self-review.mjs override "<reason>"`, only at the user's request; it is recorded in the verdict |
| Human in a terminal | `.githooks/pre-push`, enabled once per clone with `git config --local core.hooksPath .githooks` | `git push --no-verify` |

Note: `~/.gitconfig` may set a global `core.hooksPath`. A repo-local `.git/hooks/pre-push` is
then ignored, which is why the hook lives in `.githooks/` and is enabled with the local setting.

Limit: the local gate is a discipline tool, not a security boundary. A verdict file can be
forged and hooks can be skipped. The real merge gate is a CI check (see the roadmap).

## Decisions in the MVP

| Question | MVP answer |
|---|---|
| How to map skills to files | One central `skill-map.json` (path globs + regexes on added lines). Third-party skills are not edited. A skill missing from the map fails `collect` |
| Severity | One rubric (`references/severity-rubric.md`). Skills' own labels are hints only |
| False positives | Findings outside the changed lines (±3) are dropped. A low-confidence critical becomes major. The main agent re-checks every critical before the verdict |
| Tests | Off by default (`--with-tests`). Typecheck and lint always run for touched packages |
| `security` | Runs on routes, adapters, platform, CI and scripts, plus any file whose added lines match risky patterns (exec, env, innerHTML, sql.raw, tokens…) |
| `typescript-expert` | Opt-in: `--with typescript-expert` |
| Models | `sonnet` by default. `opus` for `onion-architecture` and `security` (set per route) |
| Override | Allowed and recorded with a reason (≥10 characters), for this exact diff only |

## Roadmap (after the MVP)

1. **Cache per (skill, file content, skill version)** so a re-run after a fix reviews only the changed files.
2. **`--plan` dry run**: show routing, batch count and the estimated cost without running.
3. **Baseline + inline suppressions** (`// self-review-ignore <skill>: <reason>`) for known legacy issues.
4. **`--fix`** for findings with an unambiguous fix, followed by a re-run of the changed files.
5. **PR body block**: the verdict, coverage and overrides, appended to `gh pr create --body`.
6. **Call sites of changed exports** in each batch, so breaking callers are caught.
7. **Dedup** when several skills flag the same line.
8. **Secret scan** (gitleaks, or regex for known key formats) as a deterministic critical.
9. **Spec and test heuristics**: changed logic with no test change; diff against `<package>/specs/M*.md`.
10. **False-positive register** that feeds the rubric (link it with `engineering-insights`).
11. **Dedicated verifier subagent** for criticals, in place of the main agent's self-check.
12. **The same review in CI** (GitHub Action, required check) as a merge gate that cannot be bypassed.
13. **Findings in the DevDigest findings format**, so they can be imported into the studio and later run through `reviewer-core`.
14. **LLM evals** (fixture diffs → expected BLOCK/PASS) in the `claude plugin eval` format.

## Tests

`node --test .claude/skills/pr-self-review/scripts/self-review.test.mjs` runs hermetic tests on
throwaway git repos. They cover routing, a missing skill in the map, BLOCK → hook deny,
override, a stale verdict after an edit, dropping findings outside the diff, and migration rules.

## Changelog

- **0.1.0** (2026-12-02): MVP.
