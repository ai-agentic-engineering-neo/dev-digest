# PR Self-Review — Examples

## Blocking vs. non-blocking

The merge gate is strictly `CRITICAL → block`. Everything else is reported.

| Finding | Severity | Blocks PR? | Rationale |
|---|---|---|---|
| Grounding bypass in `reviewer-core` | CRITICAL | ✅ Yes | Hallucinated line refs land in prod; `AGENTS.md` makes grounding mandatory |
| New agent prompt without `assemblePrompt` / `INJECTION_GUARD` | CRITICAL | ✅ Yes | Opens injection vector from PR body / README |
| `listen({ host: '0.0.0.0' })` or public bind | CRITICAL | ✅ Yes | DNS-rebinding guard assumes 127.0.0.1 |
| `.env` file staged, or `sk-...` / `ghp_...` string in diff | CRITICAL | ✅ Yes | Secrets off-repo rule |
| LLM `score` written to DB without recompute from survivors | CRITICAL | ✅ Yes | Lets model self-score |
| Keyword scan over PR body / README used to decide trust | CRITICAL | ✅ Yes | Denylist only catches one phrasing |
| `any` in a new public export | HIGH | ❌ No | Reported; fix recommended |
| New Drizzle migration with no mention of `pnpm db:migrate` in PR body | HIGH | ❌ No | Migrations aren't auto-applied on boot |
| Cross-package import without `@devdigest/shared` alias | HIGH | ❌ No | Path-alias rule from `AGENTS.md` |
| `useEffect` to derive state | MEDIUM | ❌ No | `react-best-practices` |
| Barrel file > 5 re-exports in a feature folder | MEDIUM | ❌ No | `react-code-structure` |
| Missing index on a new FK column | MEDIUM | ❌ No | `postgresql-table-design` |

---

## Sample report — MERGE BLOCKED

Branch `feature-l2-lection` with one CRITICAL (grounding bypass) and some HIGH / MEDIUM noise.

```markdown
# PR Self-Review — feature-l2-lection vs main

## Scope
- UI files: 2
  - client/src/app/reviews/[id]/page.tsx
  - client/src/components/FindingCard.tsx
- Backend files: 3
  - server/src/modules/reviews/service.ts
  - server/src/modules/reviews/repository.ts
  - server/src/db/migrations/0007_review_grounded_flag.sql
- Shared: 1
  - server/src/vendor/shared/schemas/review.ts
- Infra/docs: 0

## Skills loaded
- react-best-practices, react-code-structure, next-best-practices
- onion-architecture, fastify-best-practices, drizzle-orm-patterns, postgresql-table-design
- security, typescript-expert, zod
Skipped: react-testing-library (no *.test.* in diff)

## Findings

| Severity | File:Line | Skill | Rule | Fix |
|---|---|---|---|---|
| CRITICAL | server/src/modules/reviews/service.ts:42 | pr-self-review (devdigest) | Grounding bypass — findings persisted without `groundFindings()` | Pipe `llmFindings` through `groundFindings(diff, llmFindings)` before `repo.insertFindings(...)` |
| HIGH | server/src/modules/reviews/repository.ts:88 | onion-architecture | Service imports `../../adapters/github/client` directly | Move dependency behind a `GitHubClient` port in `@devdigest/shared`, inject via container |
| HIGH | server/src/db/migrations/0007_*.sql | pr-self-review (devdigest) | New migration — PR body must call out `pnpm db:migrate` | Add a "Deploy steps" section to the PR description |
| MEDIUM | client/src/app/reviews/[id]/page.tsx:17 | next-best-practices | `params` read synchronously in a Server Component | `const { id } = await params;` |
| MEDIUM | client/src/components/FindingCard.tsx:33 | react-best-practices | `useEffect` used to derive `displayText` from props | Compute `displayText` inline during render |

## Verdict
**MERGE BLOCKED** — 1 CRITICAL, 2 HIGH, 2 MEDIUM
Blocker: `server/src/modules/reviews/service.ts:42` — grounding bypass (`AGENTS.md` §Cross-cutting rules).

Next step: fix the grounding bypass, re-run `/pr-self-review`. Do NOT run `gh pr create` until verdict is `READY`.
```

---

## Sample report — READY TO OPEN PR

Clean diff, docs-only touch-up plus one component extraction.

```markdown
# PR Self-Review — docs/update-readme vs main

## Scope
- UI files: 1
  - client/src/components/Badge.tsx
- Backend files: 0
- Shared: 0
- Infra/docs: 1
  - README.md

## Skills loaded
- react-best-practices, react-code-structure, next-best-practices
- security, typescript-expert
Skipped: onion-architecture, fastify-best-practices, drizzle-orm-patterns (no backend diff), zod (no z. usage), postgresql-table-design (no migrations), react-testing-library (no *.test.* in diff)

## Findings
No findings.

## Verdict
**READY TO OPEN PR** — 0 CRITICAL, 0 HIGH, 0 MEDIUM
Next step: `gh pr create`.
```

---

## Sample report — READY — WITH WARNINGS

```markdown
# PR Self-Review — feat/repo-intel-batch vs main

## Scope
- UI files: 0
- Backend files: 4
  - server/src/modules/repo-intel/pipeline/full.ts
  - server/src/modules/repo-intel/service.ts
  - server/src/adapters/embeddings/openai.ts
  - server/src/vendor/shared/ports/embedder.ts
- Shared: 1
- Infra/docs: 0

## Skills loaded
- onion-architecture, fastify-best-practices, drizzle-orm-patterns
- security, typescript-expert, zod
Skipped: all UI skills, postgresql-table-design, react-testing-library

## Findings

| Severity | File:Line | Skill | Rule | Fix |
|---|---|---|---|---|
| HIGH | server/src/modules/repo-intel/pipeline/full.ts:47 | typescript-expert | `any` on the batch result | Narrow to `EmbedderResult[]` from `@devdigest/shared/ports/embedder` |
| MEDIUM | server/src/adapters/embeddings/openai.ts:103 | security | API error message passed to client without redaction | Log full error, return opaque `embedding_failed` code |

## Verdict
**READY — WITH WARNINGS** — 0 CRITICAL, 1 HIGH, 1 MEDIUM
The HIGH finding should be fixed in this PR if possible; not blocking.
Next step: address or acknowledge warnings, then `gh pr create`.
```

---

## Override example

When the user explicitly overrides a block:

> **User:** The grounding bypass is intentional — we're adding a debug mode that persists raw LLM output for triage. Proceed anyway.
>
> **Skill:** Override recorded. Verdict was `MERGE BLOCKED` on `server/src/modules/reviews/service.ts:42` (grounding bypass). You have accepted the risk and asked to proceed. I will not re-raise this block in this branch unless the file changes.

The override lives in the transcript — the skill does not write it to disk, and a fresh invocation on the same diff would re-raise the block.
