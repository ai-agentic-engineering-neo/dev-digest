# Breaking Change — worked examples

Three fixtures mapping to the three most common break shapes in DevDigest:
a Zod field rename (`@devdigest/shared`), a Drizzle destructive migration, and
a `reviewer-core` export removal. Use these to calibrate severity and the
migration-snippet shape.

---

## Fixture 1 — Zod field rename on a shared contract (`CRITICAL`)

### Diff
```diff
 // server/src/vendor/shared/contracts/knowledge.ts
 export const Skill = z.object({
   id: z.string(),
   name: z.string(),
   description: z.string(),
   type: SkillType,
   source: SkillSource,
-  body: z.string(),
+  markdown: z.string(),
   enabled: z.boolean(),
   version: z.number().int(),
 });
```

### Consumer probe
```sh
rg -n "\.body\b" client/src/app/skills client/src/lib/hooks
# client/src/lib/hooks/skills.ts:81  — `patch: { ..., body, ... }`
# client/src/app/skills/_components/SkillEditor/_components/ConfigTab/ConfigTab.tsx:22 — `useState(skill.body)`
# client/src/app/skills/_components/SkillEditor/_components/PreviewTab/PreviewTab.tsx:14 — `<Markdown>{skill.body}</Markdown>`
# …three more call sites
```

### Finding
```
CRITICAL · server/src/vendor/shared/contracts/knowledge.ts:128
Identifier:  Skill.body renamed to Skill.markdown
Consumers:   6 sites across client/ (hooks, ConfigTab, PreviewTab, …)
Reason:      shared TS/Zod contract; client parses the old field at runtime
Fix:         ship a deprecated alias in this PR; drop next release
```

### Suggested migration
```ts
// Zod — keep both for one release so client/ keeps compiling and parsing.
export const Skill = z.object({
  // ...
  /** @deprecated use `markdown`; removed in the next release */
  body:     z.string(),
  markdown: z.string().optional(),
});

// server/src/modules/skills/helpers.ts — dual-write in toSkillDto()
return {
  // ...
  body:     row.body,
  markdown: row.body,
};
```

### Why CRITICAL
Six live consumers. Without the alias the client's TanStack Query hooks parse
`undefined` on `skill.body`, the editor form initialises with `""`, the PR
goes out looking fine, and the first user who clicks a skill sees an empty
preview. Dropping the alias is the follow-up PR, not this one.

---

## Fixture 2 — Drizzle column drop in a migration (`CRITICAL`, automatic)

### Diff
```diff
+// server/src/db/migrations/0012_drop_skills_description.sql
+ALTER TABLE skills DROP COLUMN description;
```

### Finding
```
CRITICAL · server/src/db/migrations/0012_drop_skills_description.sql:1
Identifier:  skills.description — column drop
Kind:        destructive migration
Consumers:   (automatic — any destructive migration flags unconditionally)
Reason:      irreversible on prod data; no in-PR dual-write
Fix:         three-step dance across three PRs — see Migrations
```

### Suggested migration (three PRs)
```sql
-- PR A — 0012_add_description_new.sql
ALTER TABLE skills ADD COLUMN description_new text NOT NULL DEFAULT '';
```
```ts
// PR A — server/src/modules/skills/repository.ts
// Dual-write: every INSERT/UPDATE writes both columns.
await this.db.insert(t.skills).values({
  // ...
  description:     input.description,
  description_new: input.description,
});
```
```sql
-- PR B — one-shot backfill (ran out of band, then committed as 0013)
UPDATE skills SET description_new = description WHERE description_new = '';
-- Verify before merging the drop PR:
SELECT COUNT(*) FROM skills WHERE description_new IS DISTINCT FROM description;
-- Expected: 0
```
```sql
-- PR C — 0014_drop_description.sql (only after B is verified green on prod)
ALTER TABLE skills DROP COLUMN description;
ALTER TABLE skills RENAME COLUMN description_new TO description;
```

### Why CRITICAL (automatic)
Per the DevDigest AGENTS.md note, migrations are not auto-applied on boot and
Postgres has no rollback for `DROP COLUMN` once the migration runs. A
single-PR drop is irreversible on prod data — the three-PR dance is the only
safe shape.

### Override
Acceptable override only when the author says **"no prod data — fresh schema
under the same feature flag"** AND explicitly links the GitHub issue that
tracks the migration window. Record the override verbatim.

---

## Fixture 3 — Removed export from `reviewer-core/src/index.ts` (`CRITICAL`)

### Diff
```diff
 // reviewer-core/src/index.ts
 export { assemblePrompt, wrapUntrusted } from './prompt';
 export { reviewPullRequest, countBlockers } from './review/run';
-export { groundFindings, groundingSummary } from './grounding';
+export { groundFindings } from './grounding';
```

### Consumer probe
```sh
rg -n "groundingSummary" server/ reviewer-core/
# server/src/modules/reviews/run-executor.ts:213 — const grounding = groundingSummary(ground);
# reviewer-core/src/review/run.ts:198              — const grounding = groundingSummary(ground);
```

### Finding
```
CRITICAL · reviewer-core/src/index.ts:3
Identifier:  groundingSummary — removed from public API barrel
Kind:        reviewer-core public export dropped
Consumers:   server/src/modules/reviews/run-executor.ts:213
Reason:      review runner calls it on every PR review; dropping the export
             fails the server build and the CI runner
Fix:         re-export with @deprecated, drop next release
```

### Suggested migration
```ts
// reviewer-core/src/index.ts
export { assemblePrompt, wrapUntrusted } from './prompt';
export { reviewPullRequest, countBlockers } from './review/run';
export { groundFindings } from './grounding';

/** @deprecated use `reviewPullRequest`'s outcome.grounding; removed next release */
export { groundingSummary } from './grounding';
```

### Why CRITICAL
`reviewer-core` is consumed by `server/` via the tsconfig path alias
`@devdigest/reviewer-core` AND by the CI runner at build time. Removing an
export fails the server's `tsc --noEmit` and every scheduled CI review. One
grep shows the call site; the deprecation shim keeps the build green while
the real migration lands in the next PR.

---

## Calibration notes

- **Grep before grading.** A rename that no cross-package consumer touches is
  MEDIUM, not CRITICAL — TS catches it on the same build. Only count hits in
  packages other than the one owning the change.
- **Destructive migrations are always CRITICAL.** The grep rule doesn't apply
  — the risk is to prod data, not code paths.
- **Shim once, drop once.** Deprecated aliases that linger for three releases
  become noise. The migration-fix suggestion should always name the follow-up
  PR that removes the shim.
- **Error envelope is sacrosanct.** `{ error: { code, message, details } }`
  is parsed by every hook. Add fields next to it, never rename or move the
  existing three. Any change here is CRITICAL, grep or no grep.
- **Prompt-contract breaks are HIGH, not CRITICAL.** The code compiles and
  the schema parses — the review output just shifts. Flag so the reviewer
  can confirm the change was intentional; don't block the merge on it.
