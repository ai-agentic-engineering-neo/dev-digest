# Plan: `pr-self-review` skill (v1)

Status: **planned, not implemented**. Date: 2026-11-29.

## Goal

Review **local changes** before a pull request is opened on GitHub. Each changed
file is checked only by the skills relevant to it: UI skills on `client/` files,
backend architecture skills on `server/` and `reviewer-core/` files. If at least one
confirmed CRITICAL or HIGH finding remains, the user can't open or merge the PR.

Runs automatically before `gh pr create` / `gh pr merge` (Claude Code hook), or
manually with `/pr-self-review`.

## Decisions

| Question | Decision |
|---|---|
| What blocks | Confirmed CRITICAL **or HIGH** findings on changed lines (`introduced`) |
| Where it's enforced | Local only: a Claude Code `PreToolUse` hook, plus an optional git `pre-push` hook |
| Exceptions | Waivers are recorded in the report and added to the PR description |
| `tsc` + unit tests | Only with `--full` |
| Extras | Cache, extra deterministic checks, dedupe, `--fix`, cost estimate + `--quick`, feedback/`--stats`, INFO hints, PR description generator |

## 1. Files

```
.claude/skills/pr-self-review/
  SKILL.md                  # workflow, ≤ ~80 lines; details live in references/
  README.md
  PLAN.md                   # this file
  references/
    routing.md              # fallback table: glob → skills
    severity.md             # severity normalization + definition of HIGH for unscaled skills
    finding-schema.md       # finding / report / waiver / cache / feedback formats
    reviewer-prompt.md      # reviewer subagent prompt (versioned: promptVersion)
    verifier-prompt.md      # verifier subagent prompt
    pr-description.md       # PR description template
  scripts/
    collect-diff.mjs        # diff + file list + diffHash → JSON
    route.mjs               # files → skills (deterministic)
    checks/
      depcruise.mjs         # server: new violations vs baseline
      client-arch.mjs       # client: `pnpm arch` (depcruise + check.mjs ratchet)
      shared-drift.mjs      # only one vendor/shared copy changed
      secrets.mjs           # keys/tokens/.env/secrets.json in diff
      migrations.mjs        # db schema changed, no new migration
      hermetic-tests.mjs    # tests with real fetch/LLM/GitHub SDK, no mocks
      info.mjs              # non-blocking hints
    cache.mjs               # get/put by (skill, skillVersion, promptVersion, fileSha)
    estimate.mjs            # file / subagent / cost / time estimate
    dedupe.mjs              # merge duplicate findings across skills
    gate.mjs                # findings + waivers → verdict, writes report
    feedback.mjs            # append + --stats
    pr-body.mjs             # full PR description + waiver block
    check-gate.sh           # used by the hooks
    install-hooks.sh        # optional git pre-push
  evals/
```

Other places to touch:

- each reviewable skill's frontmatter: add `metadata.review` (`globs`, `exclude`,
  `blocking`) and `metadata.version`;
- `.claude/settings.json`: the `PreToolUse` hook;
- `.gitignore`: `.devdigest/self-review/`;
- `.claude/skills/README.md`: catalog row.

## 2. Modes

| Mode | What it runs | Can satisfy the hook? |
|---|---|---|
| `--quick` | Deterministic checks only | **No**. It's for frequent local runs |
| default | Deterministic checks + skill reviews + verifier | Yes |
| `--full` | Default + `tsc --noEmit` + unit tests of touched modules | Yes |
| `--fix` | Any mode, then a fix loop on blocking findings (§7) | Yes, after a clean re-run |
| `--no-cache` | Forces a full re-review | Yes |
| `--stats` | Feedback statistics only (§9) | n/a |

## 3. Routing (files → skills)

Routing is a deterministic script, not an LLM decision, so it is reproducible and
testable. The rules come from `metadata.review.globs` in each `SKILL.md`; skills
without that block (third-party ones) fall back to `references/routing.md`.

Initial table:

| Path in diff | Skills |
|---|---|
| `client/src/**/*.{ts,tsx}` | `frontend-ui-architecture`, `react-best-practices`, `typescript-expert` |
| `client/src/app/**` | + `next-best-practices` |
| `client/**/*.test.{ts,tsx}` | `react-testing-library` (instead of the architecture skills) |
| `server/src/**` | `onion-architecture`, `typescript-expert` |
| `server/src/**/routes.ts`, `plugins/**`, `app.ts` | + `fastify-best-practices` |
| `server/src/**/repository.ts`, `server/src/db/**` | + `drizzle-orm-patterns` |
| `server/src/db/schema*`, `server/src/db/migrations/**` | + `postgresql-table-design` |
| `reviewer-core/src/**` | `onion-architecture` (OA-L3), `typescript-expert` |
| `**/vendor/shared/**` or files using `zod` | `zod` + the shared-drift check |
| `server/**`, `client/**` (routes, auth, secrets, input handling) | `security` |
| Never routed | `mermaid-diagram`, `engineering-insights`, `pr-self-review` itself |

Large groups (> ~25 files or > N diff lines) are split into batches.

## 4. Workflow

1. **Collect.** `git fetch origin main` (offline: warn, use local `main`), then
   `base = git merge-base HEAD origin/main`. Diff the working tree against base and
   include untracked files (`git ls-files --others --exclude-standard`). Skip
   lockfiles, binaries, drizzle meta/snapshot JSON and `INSIGHTS.md`. Compute
   `diffHash = sha256(diff)`.
2. **Deterministic checks.** No LLM, zero false positives except where noted:
   - server `depcruise` (`server/.dependency-cruiser.cjs` + known violations): a new
     violation is CRITICAL (`OA-T2`);
   - client `pnpm arch` (depcruise + `frontend-ui-architecture/scripts/check.mjs`
     ratchet): a new violation is CRITICAL;
   - shared drift: only one of `server/src/vendor/shared` / `client/src/vendor/shared`
     changed → CRITICAL (`C5` / `OA-D2`);
   - **secrets**: key/token regexes + filenames (`.env*`, `secrets.json`) → CRITICAL
     that **can't be waived**;
   - **migrations**: `server/src/db/schema*` changed, no new file in
     `server/src/db/migrations/` → CRITICAL;
   - **hermetic tests**: a test imports a real LLM/GitHub SDK or calls `fetch`
     without a mock → HIGH. This is a heuristic, so it goes through the verifier;
   - `--full`: `tsc --noEmit` + unit tests in touched modules; failure → CRITICAL;
   - `--quick` stops here and prints the report.
3. **Route.** `route.mjs` → `{ skill → [files] }`, batched.
4. **Cache lookup.** A hit on `(skill, skillVersion, promptVersion, fileSha)` reuses
   stored findings and verifier verdicts. Only misses are reviewed.
5. **Estimate.** Print "N files to review (K cached), M subagents, ~$X, ~Y min".
   Ask for confirmation only above a threshold (default: >$1 or >20 subagents,
   configurable).
6. **Skill review.** One subagent per (skill, batch), all in parallel. Input: the
   skill's `SKILL.md` + relevant `references/`, the diff hunks, and full file content
   when needed. Only added/changed lines are reviewed; each finding cites the skill's
   rule ID (`OA-R1`, `D1`, `I2`, …) and is marked `introduced` or `pre_existing`.
   Results go to the cache.
7. **Dedupe.** Findings on the same `file + line` (±2 lines) with the same meaning
   merge into one, keeping every rule ID and skill and the highest severity.
8. **Normalize severity** (§5).
9. **Verify.** Every `introduced` CRITICAL/HIGH without a cached verdict goes to a
   verifier subagent: `CONFIRMED` or `REJECTED`. Only CONFIRMED counts. Verdicts are
   cached.
10. **INFO hints** (never block):
    - `service.ts` or a component changed with no test changes;
    - a new feature with no spec in `<module>/specs/`;
    - diff over ~800 lines: suggest splitting the PR.
11. **Gate.** Verdict `BLOCK` if any confirmed `introduced` CRITICAL or HIGH remains
    without a waiver, otherwise `PASS`. Report:
    `.devdigest/self-review/<sha>-<diffHash>.{json,md}`. The terminal table is grouped
    by file: severity, rules, summary, suggested fix. `pre_existing` findings are
    listed for information only.
12. **Feedback log.** Verifier rejections and waivers are appended to
    `feedback.jsonl` (§9).

Finding format:

```json
{ "skill": "onion-architecture", "ruleIds": ["OA-R1"], "severity": "CRITICAL",
  "file": "server/src/modules/pulls/routes.ts", "line": 42,
  "summary": "...", "evidence": "...", "suggestedFix": "...",
  "scope": "introduced", "verdict": "CONFIRMED" }
```

## 5. Severity normalization

- `onion-architecture`, `frontend-ui-architecture`, `react-best-practices`: their own
  CRITICAL/HIGH/MEDIUM/LOW map 1:1.
- `security`: its CRITICAL stays CRITICAL.
- Skills without a scale (`typescript-expert`, `zod`, `drizzle-orm-patterns`, …) may
  reach HIGH/CRITICAL only under concrete criteria: runtime bug, data loss, broken
  contract, security issue. Style-level issues are capped at MEDIUM.

## 6. Waivers

A waiver is a documented, one-time exception that lets a blocking finding through
without a fix (false positive the verifier missed, deliberate trade-off, urgent
hotfix), instead of bypassing the whole gate.

- **Created only on the user's explicit request**, for example: *"waive OA-R1 in
  server/src/modules/pulls/routes.ts: moving to repository in L03"*. Claude never
  proposes or adds one on its own.
- **Record:** `{ ruleId, file, severity, reason, waivedAt, diffHash }` in the report.
- **Scope:** one rule in one file for the current `diffHash`. Any change to the diff
  makes the finding come back. A reason is required.
- **Secrets findings can't be waived.**
- Waivers are logged to feedback (§9) and listed in the PR description (§10).

## 7. `--fix` loop

1. After a BLOCK, show the `suggestedFix` for each blocking finding as a diff.
2. Apply only after confirmation, finding by finding or all at once. Waived findings
   are skipped.
3. Re-run automatically; thanks to the cache, only files touched by fixes are
   re-reviewed.
4. Stop on PASS, when nothing more can be fixed automatically, or after 3 iterations.

## 8. Cache

- Stored in `.devdigest/self-review/cache/` (gitignored).
- Invalidated when file content, the skill's `metadata.version` or `promptVersion`
  changes. `--no-cache` forces a full re-review.
- The hook still checks `diffHash`: the cache only saves cost, it never replaces the
  report.

## 9. Feedback and `--stats`

- `feedback.jsonl` records each rejected or waived finding:
  `{ date, skill, skillVersion, ruleId, kind: "rejected" | "waived", file, reason }`.
- `--stats` lists rules with ≥3 rejections or waivers in the last 30 days, e.g.
  "FUA-D3: 5× rejected, review the rule wording in frontend-ui-architecture/SKILL.md".
- Local and gitignored. Conclusions worth keeping go to `INSIGHTS.md` through
  `engineering-insights`.

## 10. PR description (`pr-body.mjs`)

Generates the whole body from `references/pr-description.md`:

- **Summary:** 3–5 bullets written by Claude from the diff;
- **Modules touched:** `server` / `client` / `reviewer-core` / `e2e`;
- **Self-review:** mode, skills run, finding counts by severity, verdict;
- **INFO hints:** e.g. missing tests or spec;
- **Waivers:** table with the marker:

```markdown
## Self-review waivers
<!-- pr-self-review:<diffHash> -->
| Rule | Severity | File | Reason |
|---|---|---|---|
| OA-R1 | CRITICAL | server/src/modules/pulls/routes.ts | moving to repository in L03 |
```

Claude passes it with `gh pr create --body-file`. A user opening the PR by hand runs
the script and pastes the output.

## 11. Enforcement (local)

- **Claude Code `PreToolUse` hook** (`.claude/settings.json`) on Bash commands
  matching `gh pr create` / `gh pr merge`, running `check-gate.sh`. It reads the hook
  JSON input and blocks (exit 2, with a message) when:
  - there is no default/`--full` report for the current `HEAD+diffHash`
    (a `--quick` report doesn't count) → "run /pr-self-review first";
  - the verdict is `BLOCK` → lists the blocking findings;
  - waivers exist but the PR body lacks the `pr-self-review:<diffHash>` marker →
    "include the pr-body.mjs output".
- **Optional git `pre-push` hook** (`install-hooks.sh`): blocks a push without a PASS
  for the current diff. It can't check the PR description (no PR at push time).
- **Accepted limitation:** none of this stops a merge in the GitHub UI, and
  `--no-verify` bypasses the git hook. Local enforcement was chosen deliberately.

## 12. Tests and evals

Unit tests on fixtures, no LLM calls (tests stay hermetic):

- `route.mjs`: globs → skills;
- `dedupe.mjs`: merging, highest severity kept;
- `cache.mjs`: invalidation on file sha, skill version, prompt version;
- `gate.mjs`: CRITICAL and HIGH block; MEDIUM, INFO and `pre_existing` don't; a waiver
  unblocks; a secrets finding can't be waived; a changed `diffHash` brings the finding
  back;
- each `checks/*` script: secrets, migrations, hermetic tests, shared drift;
- `check-gate.sh`: stale report, `--quick` report rejected, missing marker;
- `feedback.mjs --stats`: thresholds;
- `estimate.mjs`: threshold logic.

Evals:

- `fetch` inside a component (D1) → BLOCK;
- `drizzle-orm` in `routes.ts` (OA-F1) → BLOCK;
- an API key in the diff → BLOCK that can't be waived;
- schema changed without a migration → BLOCK;
- a HIGH-only issue → BLOCK; with a waiver → PASS plus a body block;
- the same issue flagged by two skills → one merged finding;
- re-run after a one-file fix → only that file is re-reviewed;
- a clean diff → PASS plus a full PR description.

## 13. Stages

1. `collect-diff`, `route`, `metadata.review` + `metadata.version` in skills, unit tests.
2. Deterministic `checks/*`, `gate`, report, `--quick` / `--full`.
3. Reviewer + verifier subagents, severity normalization, `dedupe`.
4. `cache`, `estimate`, `--no-cache`.
5. Waivers, `pr-body.mjs`, INFO hints.
6. `--fix` loop.
7. Feedback log + `--stats`.
8. Claude Code hook + optional `pre-push`, evals, docs (`.claude/skills/README.md`).
