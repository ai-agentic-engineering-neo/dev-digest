---
name: breaking-change
description: "Reads the current branch's diff and flags changes to cross-boundary contracts that would silently break a consumer — HTTP routes & Zod bodies, shared TypeScript types, Drizzle schema & migrations, the DI container's public getters, reviewer-core's src/index.ts exports, SSE event shapes, and agent system prompts (behavioural contract). Grep-verifies each change against in-repo consumers before grading: an internal rename that no package imports is fine, a renamed response field consumed by client/ is CRITICAL. Pairs with pr-self-review, postgresql-table-design, zod, and onion-architecture — invoke before opening a pull request or whenever the user asks 'did I break anything downstream?', 'will client/ still compile?', 'is this migration safe?'. BLOCKS when a CRITICAL break ships (removed symbol with live callers, destructive migration, API envelope change). Trigger terms: breaking change, api break, schema break, migration safety, consumer impact, cross-package break, will this compile, before pull request."
metadata:
  tags: workflow, compatibility, contracts, api, schema, pre-pr, severity-gate, devdigest
---

# Breaking Change — DevDigest

A pre-PR check that answers one question: **does my diff change a contract someone else in the repo depends on without preserving the old shape?**

TypeScript catches most intra-repo breaks at build time. This skill catches the ones TS can't see — the HTTP response body a client hook parses at runtime, the Zod enum a form coerces, the Drizzle column a cached query selects, the DI getter another module reads off the container, the SSE event the live-log listener destructures, the agent system prompt that silently reshapes a review. A static tsc pass is clean and the next deploy still fails.

Invoke explicitly. Use it:
- After editing anything under the boundary paths listed in Step 1, before `pr-self-review` / `gh pr create`.
- When the user says *"did I break anything downstream?"*, *"is this migration safe?"*, *"will client/ still compile?"*, *"can I rename this field?"*.
- When a reviewer asks for the consumer-impact list on a specific PR.

## When to use

Load when the diff touches any of:
- `server/src/vendor/shared/contracts/**` — Zod DTOs shared across all packages (path-aliased as `@devdigest/shared`).
- `server/src/modules/**/routes.ts` — public HTTP surface (routes, methods, body/params/response schemas).
- `server/src/db/schema/**` and `server/src/db/migrations/**` — the persistence contract.
- `server/src/platform/container.ts` — DI getters consumed by every module.
- `server/src/platform/errors.ts` — the API error envelope `{ error: { code, message, details } }` parsed by `client/src/lib/api.ts`.
- `server/src/prompts/**` or `server/src/modules/agents/constants.ts` — agent system prompts (behavioural contract).
- `reviewer-core/src/index.ts` and any file it re-exports — the pure review engine's public API (consumed by server AND the CI runner).
- `.d.ts` files, or any `export` crossing a package boundary (path-alias `@devdigest/shared` / `@devdigest/reviewer-core`).

Skip:
- Doc-only (`*.md`), `*.test.*`, lockfile, CSS, pure JSDoc updates.
- `client/src/vendor/ui/**` — vendored primitives; upstream owns the contract. **Note:** when the diff edits this file anyway (as sometimes needed for new nav entries), flag as HIGH, not CRITICAL — the repo accepts the drift risk by convention.
- Pure internal renames whose grep for the old symbol shows no other-package hits.

## Core principle

**A contract is anything another package parses, grep-s for, selects from, or destructures.** The skill doesn't guess — for every changed symbol it runs a repo-wide grep for the OLD name / shape and classifies by what it finds. No consumers → safe internal change. Consumers found → missing shim is the break.

## Step 1 — Detect scope

Run in order, use the first with output:

```sh
git diff --name-only --diff-filter=ACMR origin/main...HEAD
git diff --name-only --diff-filter=ACMR HEAD
git status --porcelain
```

Keep only files matching one of the boundary globs above. Empty result → emit `NO CONTRACT-BEARING FILES IN DIFF` and exit.

For each surviving file, walk the diff hunks and extract every changed identifier that could be a contract: `z.object({ ... })` field keys, `export` names, table/column names in `pgTable(...)`, route paths/methods, class method signatures on `Container`, enum values, `RunEventKind` literals, string keys in SSE `publish(kind, ...)`.

## Step 2 — Taxonomy of breaks

For each changed identifier, decide which category it belongs to and probe for the matching consumer pattern.

| # | Category | Boundary signal | Consumer probe (grep) |
|---|---|---|---|
| 1 | **HTTP route** | path removed/renamed, method changed, status code semantics flipped | `api.get\|post\|put\|del<.*>\\("/old-path` across `client/src/lib/hooks/**` + `e2e/**` |
| 2 | **HTTP request body** | required field added, type narrowed, enum value removed from a `z.enum` | search in client hooks for the removed field name as a JSON-body key |
| 3 | **HTTP response body** | field removed/renamed/retyped, nullability narrowed | search in client code for the removed field access (`.oldField`, `["oldField"]`) |
| 4 | **Shared Zod / TS type** | `export` removed, field renamed, union narrowed, `optional()` dropped | `from "@devdigest/shared"` + the old symbol; both server AND client |
| 5 | **Drizzle schema** | column dropped/renamed, type narrowed, NOT NULL added without default, enum value removed, new FK against existing rows | `t\.<table>\.<column>`, `.select({ ... <column> ... })`, raw SQL string literals |
| 6 | **Drizzle migration** | ANY destructive SQL (`DROP`, `ALTER ... TYPE`, `ALTER ... SET NOT NULL` without `DEFAULT`) | automatic CRITICAL — see §Severity |
| 7 | **DI container** | public getter removed/renamed/signature-changed on `Container` | `container\.<name>` or `this\.container\.<name>` across `server/src/**` |
| 8 | **API error envelope** | shape of `{ error: { code, message, details } }` altered | `error.code`, `error.message`, `details` access in `client/src/lib/api.ts` + hooks |
| 9 | **reviewer-core public API** | symbol dropped from `src/index.ts`, signature on `assemblePrompt` / `reviewPullRequest` / `groundFindings` / `PromptParts` | `from "@devdigest/reviewer-core"` + the old symbol |
| 10 | **SSE / event shape** | `RunEventKind` enum change, field removed from a published payload | `runBus.publish\(` call sites AND client `onEvent` / `useQuery` SSE consumers |
| 11 | **Agent system prompt** | material change to `systemPrompt` on a seeded agent OR any file under `server/src/prompts/**` that changes how an agent is instructed | behavioural — no grep, flag for the author to confirm the review-output change was intended |
| 12 | **CLI / scripts** | step removed/renamed in `scripts/*.sh` referenced by `.github/workflows/**` or `package.json` | grep workflows + package.json scripts for the old name |

Add a finding only when the changed identifier matches a category AND the consumer probe returns ≥ 1 hit (or the category is #6 / #11, which flag unconditionally).

## Step 3 — Severity grading

| Severity | Trigger |
|---|---|
| **CRITICAL** | Consumer-probe returns ≥ 1 hit AND no backward-compat shim added in the same PR. Also: **any** destructive Drizzle migration (#6) — dropping, renaming, type-narrowing a column, adding NOT NULL without default, removing an enum value, adding an FK against existing rows. Also: any change to the API error envelope (#8). |
| **HIGH** | Cross-boundary change with no in-repo consumer broken, but external docs (`README.md`, `AGENTS.md`, `docs/agent-prompts/**`) still describe the old shape. Also: edits to `client/src/vendor/ui/**` (vendored contract drift). Also: material agent system-prompt changes (#11) — not a code break but a silent behavioural one. |
| **MEDIUM** | Rename / signature change where `tsc --noEmit` would catch the regression at build time (worth calling out so the PR description is accurate). Also: any missing JSDoc `@deprecated` on a kept-but-renamed alias. |
| **INFO** | Additive-only changes (new optional field, new route, new export). Reported as "safe addition — include in the PR description so downstream teams can adopt it". |

Pick the higher when two apply. When uncertain between HIGH and CRITICAL, prefer CRITICAL — the reviewer can downgrade manually.

## Step 4 — Suggest a migration per finding

Match the finding to one of these DevDigest-standard migration shapes. Propose the smallest safe path inline — never write to disk.

- **Renamed field / symbol** →
  ```ts
  /** @deprecated use `newName`; removed in the next release */
  export const oldName = newName;
  ```
  Ship the alias in this PR, drop it in a follow-up.

- **Dropped field** → mark optional + log a deprecation one release, then drop.
  ```ts
  // One release
  export const Body = z.object({ oldField: z.string().optional() /* @deprecated */, newField: z.string() });
  ```

- **Narrowed type** → widen the input (coerce) for one release.
  ```ts
  z.union([z.string(), z.number().transform(String)])
  ```

- **Destructive Drizzle migration** → three-step dance in separate PRs:
  1. Add the new column, dual-write in the repository.
  2. Backfill in a one-shot script + verify counts.
  3. Drop the old column.

- **Removed `reviewer-core` export** → re-export as deprecated with a one-liner pointing to the replacement, then drop next release.

- **API error envelope shape** → **do not change.** Add a new field next to `{ code, message, details }`, never rename or move an existing one.

- **Agent system prompt change** → add a one-line PR body note: "Behavioural change: `<agent>`'s prompt now …; expect review outputs to shift accordingly."

Keep each migration snippet ≤ 10 lines. If several findings share one migration (e.g., three renamed fields on one DTO), coalesce.

## Step 5 — Verdict & merge gate

- `MERGE BLOCKED` — any CRITICAL. State the exact `file:line`, the identifier, and the consumer list. Refuse `gh pr create` / `git push -u origin` unless the user says *"accept the break"*, *"migration PR tracked in #<link>"*, or *"follow-up PR coming"*. Override is recorded verbatim.
- `READY — WITH WARNINGS` — ≥ 1 HIGH, zero CRITICAL. Surface the HIGH list and the migration snippets.
- `READY` — only MEDIUM / INFO / clean. Include the INFO additions in the suggested PR description.

## Step 6 — Report format

Emit one Markdown block.

```
# Breaking Change — <branch> vs main

## Scope
- Contract files changed: 3
  - server/src/vendor/shared/contracts/knowledge.ts
  - server/src/db/schema/skills.ts
  - server/src/modules/skills/routes.ts
- Boundary files skipped: 1
  - client/src/vendor/ui/nav.ts  (vendored — HIGH, not CRITICAL)

## Findings
| Severity | File:Line | Identifier | Kind | Consumers | Fix |
| CRITICAL | server/src/vendor/shared/contracts/knowledge.ts:128 | Skill.body renamed to Skill.markdown | shared TS/Zod | client/src/lib/hooks/skills.ts:70, client/src/app/skills/.../PreviewTab.tsx:14 | deprecated alias — see §Migrations |
| CRITICAL | server/src/db/migrations/0012_drop_skills_description.sql:1 | column drop | destructive migration | (automatic) | three-step dance — see §Migrations |
| HIGH     | client/src/vendor/ui/nav.ts:26 | added Skills nav item | vendored UI drift | (none — expected) | note in PR body: "vendor patched; upstream PR TBD" |
| INFO     | server/src/modules/skills/routes.ts:65 | new GET /skills/:id/agents | additive route | (safe) | add to the PR description's "new endpoints" list |

## Migrations
### CRITICAL · knowledge.ts:128
```ts
// Zod — keep both fields for one release
export const Skill = z.object({
  // ...
  body:     z.string(),                      // @deprecated use `markdown`
  markdown: z.string().optional(),           // new
});
```
### CRITICAL · 0012_drop_skills_description.sql
```sql
-- Split into three migrations across three PRs:
-- 0012: add description_new column, dual-write in SkillsRepository.update
-- 0013: backfill script + verify count(description_new) = count(*)
-- 0014: drop description, rename description_new → description
```

## Verdict
MERGE BLOCKED — 2 CRITICAL, 1 HIGH, 0 MEDIUM, 1 INFO
Blockers:
  server/src/vendor/shared/contracts/knowledge.ts:128 — Skill.body consumed by 2 client sites
  server/src/db/migrations/0012_drop_skills_description.sql:1 — destructive drop with no backfill
```

See [`examples.md`](examples.md) for three walked-through fixtures (Zod field drop, Drizzle column rename, `reviewer-core` export removal).

## Non-goals

- **Not a semver calculator.** This skill decides "is it a break?", not "bump major vs minor". A semver skill could later consume this report.
- **Not a changelog generator.** Pair with a `changeset` workflow (future) if you need release notes.
- **Not a runtime differ.** Static analysis of the branch diff only — no API recording / replay.
- **Not a replacement for `tsc`.** TS catches most intra-repo breaks at build time. This skill catches the ones TS can't see: runtime shapes, DB, SSE, env, prompts.
- **Not a destructive-migration gate on its own.** The Drizzle migration section flags the shape; `postgresql-table-design` reviews whether the destination design is sound.
- **Does not open the PR.** On a clean verdict, hand control back to the user.

## Pairs with

- [`pr-self-review`](../pr-self-review/SKILL.md) — invokes this skill as a sub-check when the diff touches any boundary file listed in Step 1.
- [`postgresql-table-design`](../postgresql-table-design/SKILL.md) — complementary on Drizzle migrations: that skill reviews design, this skill reviews compatibility impact.
- [`zod`](../zod/SKILL.md) — complementary on contract changes: that skill reviews schema shape, this skill reviews the break it causes.
- [`onion-architecture`](../onion-architecture/SKILL.md) — composition-root changes to `Container` go through both. If you renamed a public getter, this skill flags the consumers; onion-architecture reviews whether the new shape respects the dependency rule.
- [`uncovered-branches`](../uncovered-branches/SKILL.md) — a destructive migration often introduces a new conditional in the repository's dual-write path; run both.
