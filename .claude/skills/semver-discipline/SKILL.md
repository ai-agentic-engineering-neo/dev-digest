---
name: semver-discipline
description: "Classifies the current branch's diff into MAJOR / MINOR / PATCH / NO-BUMP per workspace (server, client, reviewer-core, e2e), then checks that the package.json `version` bump, the PR title, and the CHANGELOG entry all agree with the classification. Inherits CRITICAL breaking-change findings as MAJOR. Catches the common semver pathologies — version bumped with no code change, consumer break shipped as PATCH, additive feature shipped as PATCH, MAJOR without CHANGELOG, cross-workspace reviewer-core bump the server dependency reference missed. BLOCKS when a MAJOR change ships as PATCH, when a BREAKING CHANGE title has no bump, or when a reviewer-core break breaks the server without a coordinated bump. Pairs with breaking-change (primary input), response-schema, pr-self-review, engineering-insights — invoke before opening a pull request or whenever the user asks 'what version should this be?', 'am I under-signalling?', 'is my PR title right?'. Trigger terms: semver, version bump, changelog, conventional commits, feat vs fix, major minor patch, before pull request."
metadata:
  tags: workflow, versioning, semver, changelog, pre-pr, severity-gate, devdigest
---

# Semver Discipline — DevDigest

A pre-PR check that answers two questions: **what semver category is this PR?** and **does the metadata agree?**

DevDigest workspaces aren't published to npm, but the `version` field in each `package.json` still signals to downstream — the CI runner, the forking course student, the team reading release notes. A MAJOR change shipped as PATCH gives everyone a silent surprise. This skill classifies the diff per workspace (MAJOR / MINOR / PATCH / NO-BUMP), inherits the `breaking-change` output as the authoritative MAJOR signal, and refuses a PR whose version bump, title, or CHANGELOG line disagrees with the classification.

Invoke explicitly. Use it:
- As the final pre-PR gate after `breaking-change` has run, before `pr-self-review` / `gh pr create`.
- When the user says *"what version should this be?"*, *"should this be major?"*, *"did I forget to bump?"*.
- When a reviewer asks whether a PR is under- or over-signalling its impact.

## When to use

Load when the diff touches:
- Any workspace `package.json` — specifically the `version` field.
- Any boundary file already covered by `breaking-change` (see its Step 1).
- Any `CHANGELOG.md` at the repo root or under a workspace.
- The branch's commit history — used for conventional-commit / PR-title classification.

Skip:
- Doc-only diffs that don't touch `CHANGELOG.md`.
- Config-only diffs under `.github/` / `scripts/` unless they move a release step.
- Pure test diffs (tests are PATCH or NO-BUMP by definition).

## Core principle

**Semver is a promise about consumer impact.** The promise is kept when the version number, the PR title, the CHANGELOG line, and the diff's actual boundary scope all say the same thing. Any disagreement among the four is a bug — the skill finds the disagreement, grades by which direction it fails (over-promise vs under-promise, with under-promise penalised harder), and offers the smallest reconciliation.

## Step 1 — Detect scope + classify per workspace

Run in order, first with output:

```sh
git diff --name-only --diff-filter=ACMR origin/main...HEAD
git diff --name-only --diff-filter=ACMR HEAD
git status --porcelain
```

Group changed files by workspace root (`server/`, `client/`, `reviewer-core/`, `e2e/`). For each workspace, pick exactly one bump using the rubric below. The resolution rule: when two apply, pick the higher. `breaking-change` output is authoritative for MAJOR.

| Bump | Trigger |
|---|---|
| **MAJOR** | ≥ 1 CRITICAL from `breaking-change` scoped to this workspace. Also: any destructive Drizzle migration in `server/`; any removed export from `reviewer-core/src/index.ts`; any API error-envelope change in `server/src/platform/errors.ts`. |
| **MINOR** | Additive-only cross-boundary change in this workspace — new route, new Zod optional field, new DTO export, new Container getter, new agent prompt option, new UI route, new hook. |
| **PATCH** | Internal bug fix, refactor, dependency bump, non-boundary change. No consumer-visible shape change. |
| **NO-BUMP** | Pure tests, docs, CI config, generated code, lockfile-only. Version must NOT bump; CHANGELOG entry optional. |

## Step 2 — Pathology taxonomy

For every workspace, check the metadata against the classification.

| # | Pathology | What to find |
|---|---|---|
| 1 | **Version bumped, no code changed** | `<pkg>/package.json`'s `version` field bumped but no non-metadata file under `<pkg>/src/**` changed |
| 2 | **Consumer break shipped as PATCH** | `breaking-change` flagged a CRITICAL in this workspace, bump is PATCH or absent |
| 3 | **Additive feature shipped as PATCH** | Diff adds a new route / export / DTO field, bump is PATCH |
| 4 | **MAJOR / MINOR bump with no corresponding boundary change** | `version` field crossed `.0.0` or `.0`, diff has no boundary file change — accidental bump |
| 5 | **PR title says `fix:` but diff is a feature** | Conventional-commit header on PR title (or merge commit) disagrees with classifier |
| 6 | **PR title says `BREAKING CHANGE` / `feat!:` but no bump** | Title claims the break; `version` field didn't move |
| 7 | **CHANGELOG missing or at wrong level** | A MAJOR / MINOR PR has no entry under its heading, or is logged under the wrong heading |
| 8 | **Cross-workspace skew** | `reviewer-core` changed but its version didn't bump even though `server/` consumes it via path alias (internal-consumer break) |
| 9 | **Dependency range widened without note** | `package.json` range changed `^1.2.3` → `*` / `latest` / `>=1.2.3` — a bump-category change in disguise |
| 10 | **Shared contract edited without CHANGELOG** | `server/src/vendor/shared/contracts/**` changed but no CHANGELOG entry names the affected type |

Add a finding only when the pathology probe matches the diff literally.

## Step 3 — Severity grading

| Severity | Trigger |
|---|---|
| **CRITICAL** | #2 (MAJOR shipped as PATCH — downstream consumers won't know to migrate); #6 (title claims break, no bump — any future release automation would miss it); #8 (cross-workspace break the monorepo compile swallows). Downgrade to HIGH when the affected workspace is pre-`1.0.0` (lower consumer surprise — but still worth flagging). |
| **HIGH** | #3 (MINOR shipped as PATCH); #7 (CHANGELOG missing on a MAJOR/MINOR); #10 (contract edit with no CHANGELOG mention); #9 (silently widened range). |
| **MEDIUM** | #1 (bump with no code change — merge artefact); #4 (unexpected MAJOR); #5 (title vs diff disagreement). |
| **INFO** | Correctly classified PRs. Emit the suggested PR description + CHANGELOG line and move on. |

## Step 4 — DevDigest invariants

- **Monorepo scoping**: classification runs per workspace. One PR can be MAJOR for `reviewer-core` and PATCH for `client/` simultaneously; both bumps must land.
- **Internal consumption counts**: `reviewer-core` has one consumer (`server/`), but it IS a consumer. A `reviewer-core` MAJOR without a server dependency reference update IS #8.
- **No publish, no excuse**: course students fork this repo. A MAJOR landed as PATCH gives them a silent surprise on their next `git pull`. CHANGELOG + bump are the only signal.
- **Database migrations ARE MAJOR for `server/`**: inherited from `breaking-change`. Any destructive SQL promotes server to MAJOR this PR.
- **Agent prompt changes get special treatment**: a materially different `systemPrompt` on a seeded agent is MINOR (behaviour addition) or MAJOR (behaviour removal) for `server/`, never PATCH.
- **Cross-workspace path alias IS an implicit dependency**: `server` imports `reviewer-core` via `tsconfig.json` path alias, not a `package.json` dependency range. Treat the alias as a dependency for #8 — a `reviewer-core` MAJOR without a coordinated `server` bump mis-signals to forkers.

## Step 5 — Suggest a one-line fix per finding

Snippets ≤ 10 lines. Prefer the one-line fix.

- **#1 (bump, no code)** → "Revert the version bump in `<pkg>/package.json`, or add the forgotten code change; the two must land together."
- **#2 (MAJOR as PATCH)** →
  ```json
  { "name": "@devdigest/<pkg>", "version": "2.0.0" }
  ```
  AND add to `<pkg>/CHANGELOG.md`:
  ```
  ## 2.0.0 — <YYYY-MM-DD>
  ### Breaking
  - <one-line summary of the break>
  ```
- **#3 (MINOR as PATCH)** → bump the minor; add a `### Added` entry under the new version heading.
- **#5 (title mismatch)** → rename the PR title from `fix: …` to `feat: …` (or vice versa).
- **#6 (title claims break, no bump)** → either bump to MAJOR OR drop the `BREAKING CHANGE:` footer / `!` suffix from the title.
- **#7 (missing CHANGELOG)** →
  ```
  ## <version> — <YYYY-MM-DD>
  ### Breaking   # or ### Added / ### Changed / ### Fixed
  - <one-line summary>
  ```
- **#8 (cross-workspace skew)** → bump `reviewer-core`'s `version` AND, if `server/package.json` references `reviewer-core` via a semver range, update that range to the new major.

## Step 6 — Verdict + report format

Values: `MERGE BLOCKED`, `READY — WITH GAPS`, `READY`. Override language: *"accept the under-classification"*, *"version will bump at release cut"*, *"CHANGELOG lands in follow-up #<link>"* — recorded verbatim.

```
# Semver Discipline — <branch> vs main

## Classification
- reviewer-core    : MAJOR  (inherits breaking-change: groundingSummary export dropped)
- server           : MAJOR  (consumes reviewer-core MAJOR; also adds skills module — MINOR on its own)
- client           : MINOR  (new /skills page, no breaking change)
- e2e              : NO-BUMP (test-only diff)

## Findings
| Severity | Workspace | Pathology | Current | Required | Fix |
| CRITICAL | server    | #2 MAJOR as PATCH | 0.4.1  | 1.0.0 | bump + CHANGELOG — see §Fixes |
| HIGH     | client    | #7 CHANGELOG missing | — | add 0.5.0 heading | see §Fixes |
| MEDIUM   | server    | #5 PR title says "fix:" | fix: wire skills | feat!: wire skills + …  | rename PR |

## Fixes
### CRITICAL · server/package.json
```json
{ "name": "@devdigest/api", "version": "1.0.0" }
```
### CRITICAL · server/CHANGELOG.md
```
## 1.0.0 — 2026-12-03
### Breaking
- reviewer-core dropped `groundingSummary` export; now surfaced via reviewPullRequest's outcome.
- Skills module added; the agents module now consumes skillsRepo.
```

## Verdict
MERGE BLOCKED — 1 CRITICAL, 1 HIGH, 1 MEDIUM
Blocker: server/package.json — MAJOR change (consumes reviewer-core break) shipped as PATCH
```

## Non-goals

- **Not a release-notes generator.** Skill drafts the entry line; the author formats and merges it.
- **Not a publisher.** Doesn't run `npm publish`, `pnpm publish`, or `changesets`. Only validates the metadata would be correct IF published.
- **Not a dependency vulnerability scanner.** Pair with `security` / `npm audit`.
- **Not a replacement for `breaking-change`.** This skill reads that skill's output; it doesn't duplicate the boundary scan.
- **Not an opinion on SemVer vs CalVer.** The repo uses SemVer per `package.json` version fields; this skill enforces that choice, not debates it.
- **Does not open the PR.**

## Pairs with

- [`breaking-change`](../breaking-change/SKILL.md) — primary input. Every CRITICAL promotes the workspace to MAJOR.
- [`response-schema`](../response-schema/SKILL.md) — a tightened response schema is a MAJOR bump trigger for `server/`.
- [`pr-self-review`](../pr-self-review/SKILL.md) — invokes this skill as the final sub-check once all others have scored, so the classification reflects every finding.
- [`engineering-insights`](../engineering-insights/SKILL.md) — MAJOR bumps deserve an INSIGHT.md entry explaining why the break was worth it.
