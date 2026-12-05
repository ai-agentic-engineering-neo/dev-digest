---
name: deprecation-policy
description: "Reads the current branch's diff for every new, edited, or removed `@deprecated` JSDoc tag (and symbols dropped near a recently-deprecated marker) and enforces the four obligations of a well-formed deprecation: a replacement pointer, a removal target version, a CHANGELOG `### Deprecated` entry, and a shim still covered by at least one test until removal. Catches the common anti-patterns: deprecation with no replacement, removal before the window expires (<1 MINOR), overdue deprecations rotting past their target, internal self-use of a symbol the team already warned against, hard-dropping a dual-written Drizzle column without the three-PR dance. BLOCKS when a CRITICAL violation ships (early removal, missing replacement, dual-column drop). Pairs with breaking-change, semver-discipline, postgresql-table-design, typescript-expert, engineering-insights — invoke before opening a pull request or whenever the user asks 'is this deprecation well-formed?', 'can I remove this yet?', 'am I still using the deprecated version internally?'. Trigger terms: deprecation, @deprecated, deprecation policy, removal window, shim lifecycle, dual-write drop, legacy symbol, before pull request."
metadata:
  tags: workflow, lifecycle, deprecations, jsdoc, pre-pr, severity-gate, devdigest
---

# Deprecation Policy — DevDigest

A pre-PR gate for the graceful path between "working today" and "removed in a future release".

`breaking-change` catches the moment a contract shifts. `semver-discipline` makes the version label reflect it. `deprecation-policy` governs the time in between: when a symbol / route / field is marked `@deprecated`, it enforces that the deprecation is well-formed (points to a replacement, has a removal target), tracked (CHANGELOG entry, age is monitored), honoured (not removed early, not kept past its window, not used internally), and tested (the shim still works until the removal lands).

Invoke explicitly. Use it:
- After adding, editing, or removing `@deprecated` tags, before `pr-self-review` / `gh pr create`.
- When the user says *"is this deprecation well-formed?"*, *"can I remove this yet?"*, *"did I ship the shim correctly?"*, *"am I still using the deprecated version internally?"*.
- When a reviewer asks about the lifecycle of a specific symbol.

## When to use

Load when the diff touches:
- Any file where a `@deprecated` JSDoc tag is **added**, **edited**, or **removed**.
- Any file where a previously-`@deprecated` export is **dropped** (to verify the removal is within policy).
- `**/CHANGELOG.md` — cross-check `### Deprecated` entries.
- `server/src/db/migrations/**` — destructive migrations that drop a column previously dual-written are in scope.
- `server/src/vendor/shared/contracts/**`, `reviewer-core/src/index.ts`, `server/src/platform/container.ts`, `server/src/modules/**/routes.ts` — boundary files where deprecations have consumer impact.

Skip:
- Doc-only diffs that don't mention deprecation.
- `*.test.*` unless they assert deprecation behaviour.
- Pure internal renames with no `@deprecated` tag anywhere nearby.

## Core principle

**A deprecation is a promise with four obligations:** (a) point at the replacement, (b) commit to a removal version, (c) log it so downstream can plan, (d) keep it working until removal. Break any of the four and the deprecation is worse than a clean break — it's a trap with a comforting warning. This skill reads each `@deprecated` tag the diff touches and checks all four, grading by which obligation failed.

## Step 1 — Detect scope

Run in order, first with output:

```sh
git diff --name-only --diff-filter=ACMR origin/main...HEAD
git diff --name-only --diff-filter=ACMR HEAD
git status --porcelain
```

For each changed file in scope, extract:

1. **New `@deprecated` tags** — JSDoc comments present in the current file that weren't in the previous commit's version.
2. **Edited `@deprecated` tags** — comment text changed; replacement pointer may have shifted.
3. **Removed `@deprecated` tags** — tag disappeared; either because the symbol was dropped (Taxonomy #2) or the dev undeprecated it (rare; Taxonomy #8).
4. **Dropped symbols that were previously deprecated** — grep the previous commit for `@deprecated` near the dropped symbol's definition.
5. **Age inference** — `git log -L :<symbol>:<file>` to find when the `@deprecated` tag first appeared.

Empty result → emit `NO DEPRECATION SIGNALS IN DIFF` and exit.

## Step 2 — Taxonomy

| # | Pathology | What to find |
|---|---|---|
| 1 | **Deprecation without replacement pointer** | New `@deprecated` tag text does not contain the word `use`, `see`, or `no replacement` |
| 2 | **Deprecation without removal target** | New `@deprecated` tag has no `removed in vN.M.0` / `removed next release` directive |
| 3 | **Removal before window expired** | Symbol dropped in this PR was `@deprecated` for fewer than 1 MINOR release cycle |
| 4 | **Overdue deprecation** | `@deprecated` tag is older than 2 MINOR cycles with no removal in this PR — shim has rotted |
| 5 | **Replacement symbol doesn't exist** | `use <X>` pointer references a symbol that cannot be found in the SAME package (unless `from @devdigest/<other>` is written explicitly — the cross-package escape hatch) |
| 6 | **Internal self-use** | The repo itself still calls the deprecated symbol — the team is ignoring its own warning |
| 7 | **Deprecated symbol has no test** | After deprecation, the covering test was deleted; the shim could silently regress and no one would know |
| 8 | **Un-deprecation without note** | `@deprecated` tag removed from a kept symbol with no CHANGELOG mention — status change invisible |
| 9 | **CHANGELOG missing deprecation entry** | New `@deprecated` tag landed without a `### Deprecated` entry under the current version heading |
| 10 | **Hard removal of a dual-written column** | Drizzle migration drops a column that was recently dual-written (grep repo history for `<col>_new` ↔ `<col>` pattern) without the three-PR dance from `breaking-change`'s Fixture 2 |
| 11 | **Soft deprecation without tag** | Comment like `// TODO: remove`, `// legacy:`, `// old:`, lowercase `// deprecated` — machine-unreadable; the lifecycle can't be tracked |

Add a finding only when the probe matches literally.

## Step 3 — Severity grading

| Severity | Trigger |
|---|---|
| **CRITICAL** | #3 (early removal — consumers followed the deprecation's timeline and got bitten); #5 (replacement doesn't exist — the shim points at nothing); #10 (hard-removal of a dual-written column without the three-PR dance). |
| **HIGH** | #1 (no replacement pointer); #2 (no removal target); #4 (overdue deprecation — shim rot risk); #6 (internal self-use — team ignoring the warning); #9 (missing CHANGELOG entry). |
| **MEDIUM** | #7 (no test for the shim); #8 (undeprecation with no note); #11 (soft deprecation — upgrade to formal). |
| **INFO** | Well-formed deprecations with pointer + target + CHANGELOG entry. Emit the suggested PR description and move on. |

When two apply, pick higher.

## Step 4 — DevDigest invariants to encode

- **Windows are version-based, not calendar-based.** The team doesn't ship on a cadence, so "one MINOR cycle" is the default removal window — not "30 days". Pre-`1.0.0` workspaces get a half-grade pardon: CRITICAL on an early removal downgrades to HIGH (breaks are expected during the shakedown).
- **CHANGELOG section**: deprecations go under `### Deprecated` at the version heading; removals go under `### Removed`.
- **Replacement pointer form**: `use <NewSymbol>`, `use <NewSymbol> (see <file:line>)`, or explicit `no replacement — <reason>`. Free-form English works; the parser only requires one of `use`, `see`, or `no replacement`.
- **Cross-package replacements need the escape hatch**: `use <Symbol> from @devdigest/<other>` opts out of the same-package grep check (#5). Without the `from @devdigest/…` clause, the skill grep-s only the same package.
- **Internal self-use is a smell, not a crime.** Flag HIGH (not CRITICAL) — sometimes the deprecated path is the only entry point today; the team is mid-migration.
- **Drizzle dual-write deprecations** have their own shape: `<col>_new` column present, both written, backfill script committed → safe to drop. Missing any one → #10 CRITICAL.
- **Prompt deprecations** (changed agent `systemPrompt`) are behavioural, not textual — they get MINOR via `semver-discipline` + an INSIGHT.md note via `engineering-insights`. Explicitly out of scope here.

## Step 5 — Suggest a one-line fix per finding

Snippets ≤ 10 lines. Prefer the one-line fix.

- **#1 (no replacement)** →
  ```ts
  /** @deprecated use `groundFindings().summary`; removed in v2.0.0 */
  export function groundingSummary(…) { … }
  ```
- **#2 (no removal target)** → append `; removed in vN.M.0` or `; removed next release` to the JSDoc.
- **#3 (early removal)** → "Revert the removal; the deprecation window expires at vN+1.0.0 (currently at vN.M.x). Add the removal in the next MAJOR release PR."
- **#4 (overdue)** → "Either remove the symbol in this PR (add CHANGELOG `### Removed`) OR extend the window explicitly: `@deprecated — removal deferred to vN+2.0.0 because <reason>`."
- **#5 (missing replacement)** → "Fix the pointer — `use X` references `X` which doesn't exist in this package. Did you mean `<nearest match>`? For cross-package replacements, write `use X from @devdigest/<other>`."
- **#6 (internal self-use)** → migrate the internal callers first; the `@deprecated` tag is premature until the team's own code stops calling the symbol.
- **#7 (no test)** → add a one-line regression test:
  ```ts
  it("deprecated groundingSummary() still returns the summary string", () => {
    expect(groundingSummary(outcome)).toBe(outcome.grounding);
  });
  ```
- **#8 (un-deprecation)** → add to CHANGELOG:
  ```
  ### Changed
  - Un-deprecated `oldSymbol` — turns out it's still the right call for <reason>.
  ```
- **#9 (missing CHANGELOG)** →
  ```
  ### Deprecated
  - `groundingSummary` — use `reviewPullRequest`'s `outcome.grounding`; removed in v2.0.0.
  ```
- **#10 (dual-write drop)** → block; require the three-PR dance from `breaking-change`'s Fixture 2 (add column → dual-write + backfill → drop).
- **#11 (soft deprecation)** → upgrade the comment to a real `@deprecated` JSDoc + CHANGELOG entry, or delete the comment.

## Step 6 — Verdict + report format

Values: `MERGE BLOCKED`, `READY — WITH GAPS`, `READY`. Override language: *"accept the shim rot — tracked in #<link>"*, *"removal confirmed safe — no in-repo consumers"*, *"internal migration pending — deprecation stays"* — recorded verbatim.

```
# Deprecation Policy — <branch> vs main

## Scope
- New deprecations: 2
  - server/src/platform/errors.ts:14   (ApiError → use AppError)
  - reviewer-core/src/index.ts:3       (groundingSummary → outcome.grounding)
- Removed previously-deprecated symbols: 1
  - server/src/modules/agents/service.ts:23  (toAgentDto re-export — tagged 3 commits ago)
- Overdue deprecations detected: 0

## Findings
| Severity | File:Line | Symbol | Pathology | Fix |
| CRITICAL | server/src/modules/agents/service.ts:23 | toAgentDto re-export | #3 removed after <1 MINOR window | revert; remove next MAJOR |
| HIGH     | server/src/platform/errors.ts:14 | ApiError | #2 no removal target | add "removed in v2.0.0" |
| HIGH     | reviewer-core/CHANGELOG.md | groundingSummary | #9 missing ### Deprecated entry | see §Fixes |
| MEDIUM   | server/src/modules/reviews/run-executor.ts:213 | groundingSummary | #6 internal self-use | migrate caller first |

## Fixes
### CRITICAL · server/src/modules/agents/service.ts:23
```ts
/** @deprecated use `./helpers.toAgentDto`; removed in v2.0.0 */
export { toAgentDto } from "./helpers";
```
### HIGH · reviewer-core/CHANGELOG.md
```
## 0.4.0 — 2026-12-03
### Deprecated
- `groundingSummary` — use `reviewPullRequest`'s `outcome.grounding`; removed in v1.0.0.
```

## Verdict
MERGE BLOCKED — 1 CRITICAL, 2 HIGH, 1 MEDIUM
Blocker: server/src/modules/agents/service.ts:23 — re-export removed before deprecation window expired
```

See [`examples.md`](examples.md) for three walked-through fixtures (missing-pointer + missing-target, early removal, correctly-formed deprecation).

## Non-goals

- **Not a migration script runner.** Doesn't execute the dual-write backfill.
- **Not a dependency vulnerability scanner.** `npm audit` / `security` skill owns that.
- **Not a deprecation-schedule planner.** Doesn't propose *when* to ship the removal; only enforces the window the author committed to.
- **Not an opinion on deprecation vs clean break.** The team may skip deprecation entirely for an internal change; this skill fires only when a `@deprecated` tag is present.
- **Not a prompt-deprecation tool.** Agent system-prompt changes go through `semver-discipline` + `engineering-insights`.
- **Does not open the PR.**

## Pairs with

- [`breaking-change`](../breaking-change/SKILL.md) — the fix-suggestions in that skill (deprecated-alias shim, dual-write migration) ARE this skill's enforcement surface.
- [`semver-discipline`](../semver-discipline/SKILL.md) — a new deprecation is a MINOR; a removal (honouring the window) is a MAJOR. This skill checks the window; that skill checks the bump.
- [`postgresql-table-design`](../postgresql-table-design/SKILL.md) — the dual-write / backfill / drop dance for DB columns originates there; #10 enforces it was actually followed.
- [`typescript-expert`](../typescript-expert/SKILL.md) — JSDoc `@deprecated` shape, replacement pointer syntax.
- [`engineering-insights`](../engineering-insights/SKILL.md) — overdue deprecations (#4) often deserve an INSIGHT.md entry explaining the deferral.
- [`pr-self-review`](../pr-self-review/SKILL.md) — invokes this skill as a sub-check when the diff contains any `@deprecated` signal.
