# Deprecation Policy — worked examples

Three fixtures: a new deprecation that forgot its two mandatory halves, an early removal, and a correctly-formed deprecation for calibration.

---

## Fixture 1 — new deprecation, missing pointer + removal target + CHANGELOG (`HIGH` × 3)

### Diff
```diff
 // server/src/platform/errors.ts
+/** @deprecated */
 export class ApiError extends Error {
   constructor(public readonly code: string, message: string, public readonly statusCode = 400) {
     super(message);
   }
 }
```

### Findings
```
HIGH · server/src/platform/errors.ts:14 — ApiError — #1 no replacement pointer
       JSDoc just says "@deprecated"; nothing tells a reader what to use instead.
HIGH · server/src/platform/errors.ts:14 — ApiError — #2 no removal target
       No "removed in vN.M.0" or "removed next release" directive.
HIGH · server/CHANGELOG.md             — ApiError — #9 CHANGELOG missing ### Deprecated
       The new tag landed but no release-note entry mentions it.
```

### Suggested fix
```ts
/** @deprecated use `AppError` from this file; removed in v2.0.0 */
export class ApiError extends Error { … }
```
```md
// server/CHANGELOG.md
## 0.5.0 — 2026-12-03
### Deprecated
- `ApiError` — use `AppError`; removed in v2.0.0.
```

### Verdict
`READY — WITH GAPS`. Three HIGH, zero CRITICAL. Not a merge blocker — the deprecation is real, just under-documented. Fix in this PR so downstream can act on the warning.

### Why HIGH, not CRITICAL
No consumer migration is required *yet* — the symbol still works. The failure mode is "forkers can't plan because the tag doesn't tell them what to do or when it goes away". Annoying, fixable in two lines, flagged HIGH so it lands this cycle.

---

## Fixture 2 — early removal (`CRITICAL`)

### Setup (one commit on the branch)
```diff
 // server/src/modules/agents/service.ts  (commit N-3, three commits ago on this branch)
+/** @deprecated use `./helpers.toAgentDto`; removed in v2.0.0 */
+export { toAgentDto } from "./helpers";
```
(Current workspace version: `0.4.0`. No release has been cut since the tag landed.)

### Diff (current PR, three commits later)
```diff
 // server/src/modules/agents/service.ts
-/** @deprecated use `./helpers.toAgentDto`; removed in v2.0.0 */
-export { toAgentDto } from "./helpers";
```

### Findings
```
CRITICAL · server/src/modules/agents/service.ts:23 — toAgentDto re-export — #3 removed before window expired
          @deprecated tag landed 3 commits ago; no MINOR release cycle has elapsed.
          Promised removal was v2.0.0; current workspace version is 0.4.0.
          A forker who followed the warning timeline would now hit an unexpected break.
HIGH     · server/CHANGELOG.md — #9 ### Removed entry missing (no release note for the drop)
```

### Suggested fix
```ts
// Restore the re-export. Keep until the team actually cuts v2.0.0.
/** @deprecated use `./helpers.toAgentDto`; removed in v2.0.0 */
export { toAgentDto } from "./helpers";
```

### Override
Acceptable only when the author writes **"no external forkers tracking this yet; the re-export never left main"** AND the PR confirms the tag never shipped to a tagged release. Record verbatim.

### Why CRITICAL
The tag was a *promise*. Consumers (future-forkers, CI runner, team itself) who read `removed in v2.0.0` planned accordingly. Dropping the shim at v0.5.0 breaks that contract. The right path is to restore the re-export and remove it in the actual v2.0.0 release PR.

---

## Fixture 3 — correctly-formed deprecation (`INFO`, calibration reference)

### Diff
```diff
 // reviewer-core/src/index.ts
 export { assemblePrompt, wrapUntrusted } from "./prompt";
 export { reviewPullRequest, countBlockers } from "./review/run";
 export { groundFindings } from "./grounding";
+/** @deprecated use `reviewPullRequest`'s `outcome.grounding` string; removed in v1.0.0 */
+export { groundingSummary } from "./grounding";
```
```diff
 // reviewer-core/CHANGELOG.md
+## 0.4.0 — 2026-12-03
+### Deprecated
+- `groundingSummary` — use `reviewPullRequest`'s `outcome.grounding`; removed in v1.0.0.
```
```diff
 // reviewer-core/src/grounding.test.ts  (regression test added for the shim)
+it("deprecated groundingSummary() still returns the summary string", () => {
+  expect(groundingSummary(ground)).toBe("3/4 passed");
+});
```

### Classifier output
```
Classification
- new deprecations : 1 (reviewer-core: groundingSummary)
- all four obligations met:
  (a) replacement pointer: "use `reviewPullRequest`'s `outcome.grounding`" ✓
  (b) removal target:      "removed in v1.0.0"                                ✓
  (c) CHANGELOG entry:     reviewer-core/CHANGELOG.md:## 0.4.0 — ### Deprecated ✓
  (d) shim covered:        grounding.test.ts:15 — regression test exists      ✓

Findings: none.
Verdict:  READY.
```

### Suggested PR description additions
- *Deprecated:* `groundingSummary` — use `reviewPullRequest`'s `outcome.grounding`. Shim remains until v1.0.0.
- *Migration:* internal consumer in `server/src/modules/reviews/run-executor.ts:213` migrated in this PR (so #6 doesn't fire next time).

---

## Calibration notes

- **The four obligations are AND, not OR.** A perfect replacement pointer with no removal target is still HIGH on #2.
- **Pointer wording is lenient; structure is strict.** `use X`, `use X from @devdigest/shared`, `see <file:line>`, and `no replacement — inline directly` all count. Just `@deprecated` with free prose that doesn't contain one of those words fails #1.
- **Window counts from the tag's first git commit, not from PR-open date.** A tag that lived on a feature branch for a week doesn't count — the window starts when the commit landed on `origin/main` (or the current branch's base).
- **Pre-`1.0.0` gets a half-grade pardon.** A pre-1.0 workspace's CRITICAL downgrades to HIGH — early-stage code gets tactical breaks — but the finding still reports.
- **#6 internal-self-use is usually a MIGRATION TODO, not a bug.** Downgrade acceptance language: "migrating callers in follow-up #<link>". Don't gate on it unless the team's own code is literally the only remaining consumer (in which case the deprecation is the goal, not the problem).
- **#10 dual-write drops are non-negotiable CRITICAL.** The `description_new` → backfill → drop dance exists because Postgres `DROP COLUMN` is irreversible on prod data. No override language short of "fresh schema, no prod data" clears it.
- **Dropping a deprecated symbol that has *never* had an `@deprecated` tag in main history doesn't fire this skill.** That's `breaking-change` territory. This skill only cares when the lifecycle marker was present.
