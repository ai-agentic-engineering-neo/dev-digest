---
name: pr-self-review
description: "Local pre-PR self-review workflow for DevDigest. Runs over the current branch's diff before a pull request is opened on GitHub (gh pr create, git push -u origin) or whenever the user asks to check / review / audit open changes. Detects which files changed, routes UI changes through the frontend skills (react-best-practices, react-code-structure, next-best-practices, react-testing-library) and backend changes through the backend / architecture skills (onion-architecture, fastify-best-practices, drizzle-orm-patterns, postgresql-table-design), plus always-on security, typescript-expert, and zod. Enforces DevDigest-specific invariants from AGENTS.md (grounding, injection guard, 127.0.0.1 binding, secrets off-repo). Emits a severity-tagged report and BLOCKS the merge/PR when any CRITICAL issue is found. Trigger terms: pr self-review, pre-pr check, pre-merge check, review my branch, review open changes, before pull request, before pushing, gh pr create, open pr."
metadata:
  tags: workflow, pr, pre-merge, self-review, code-review, severity-gate, devdigest
---

# PR Self-Review — DevDigest

A pre-flight check that runs over the current branch's diff before a PR is opened. Composes the existing per-domain skills, adds DevDigest-specific invariants from `AGENTS.md`, and gates on CRITICAL findings.

This skill is **invoked**, not automatic. The L06 arc of the course will move the trigger into a `settings.json` hook — until then, run it explicitly:
- Before `gh pr create` / `git push -u origin <branch>`.
- When the user says *"review my changes"*, *"check what I've got open"*, *"ready to PR?"*.

## When to use

Load this skill:
- Before opening a pull request on GitHub.
- Before pushing a feature branch for the first time.
- After a long editing session, to validate the diff against project invariants.
- When reviewing someone else's local branch via `git fetch` + checkout.

Skip for:
- Documentation-only changes (no `*.md` → code mapping to validate).
- Pure dependency bumps (`pnpm-lock.yaml`-only diffs).
- Reverts of a single commit on `main`.

## Core principle

**One CRITICAL finding = blocked PR.** The skill produces a verdict, not a suggestion. HIGH / MEDIUM findings are reported but not blocking. The user can override a block only with an explicit "proceed anyway" statement — the skill does not bypass itself.

## Step 1 — Detect scope

Run these in order, pick the first with output:

```sh
git diff --name-only --diff-filter=ACMR origin/main...HEAD   # committed vs main
git diff --name-only --diff-filter=ACMR HEAD                 # uncommitted vs HEAD
git status --porcelain                                        # fallback for untracked
```

If none produce changes → emit `NO CHANGES TO REVIEW` and exit. Do not load any sub-skill.

Bucket every changed path:

| Bucket | Path globs |
|---|---|
| **UI** | `client/**` (notably `client/src/app/**`, `client/src/components/**`, `client/src/lib/**`) |
| **Backend** | `server/src/modules/**`, `server/src/adapters/**`, `server/src/platform/**`, `server/src/db/**`, `server/src/prompts/**`, `reviewer-core/**` |
| **Shared** | `server/src/vendor/shared/**`, `e2e/**`, any file containing `z.` (Zod) |
| **Infra / docs** | `scripts/**`, `*.md`, `*.yml`, `docker-compose*.yml`, `.github/**` — reported but not deep-scanned |

A path can land in multiple buckets (e.g., a Zod schema in `server/src/vendor/shared` is both **Backend** and **Shared**).

## Step 2 — Load skills by bucket

Load only the skills whose bucket matched. Skipping unneeded skills keeps the review focused and the report short.

### UI files → load
| Skill | Scans for |
|---|---|
| `react-best-practices` | hook misuse, state anti-patterns, unnecessary `useEffect`, derived-state bugs |
| `react-code-structure` | feature-folder leaks, cross-feature imports, barrel-file bloat, nesting depth |
| `next-best-practices` | RSC/client boundary, async `params`/`searchParams`, metadata, route handler shape |
| `react-testing-library` | **only if** the diff contains `*.test.tsx` / `*.test.ts` under `client/` |

### Backend files → load
| Skill | Scans for |
|---|---|
| `onion-architecture` | inward adapter imports, Drizzle in services, missing ports, composition-root bypass |
| `fastify-best-practices` | missing Zod schemas on routes, wrong error handling, plugin encapsulation, hook misuse |
| `drizzle-orm-patterns` | N+1 queries, missing transactions, raw SQL without reason, bad relations |
| `postgresql-table-design` | **only if** `server/src/db/migrations/**` or `*.sql` changed |

### Always load (any bucket)
| Skill | Scans for |
|---|---|
| `security` | OWASP Top 10, secrets in diff, injection sinks, auth/authorization bypass, unsafe uploads |
| `typescript-expert` | `any`, unsafe casts, `@ts-ignore`, loose generics, missing `readonly` on public APIs |
| `zod` | **only if** the diff contains `z.`, `.safeParse`, `.parse`, or `z.infer` |

## Step 3 — DevDigest-specific invariants (hard-coded in this skill)

These are project rules from `AGENTS.md` and `CLAUDE.md` that no generic skill catches. Each produces a **CRITICAL** finding.

| Invariant | Signal | Source |
|---|---|---|
| **Grounding is mandatory** | A finding is returned from `reviewer-core` without passing through `groundFindings()` | `reviewer-core/src/grounding.ts`, `AGENTS.md` §Cross-cutting rules |
| **Injection guard on every agent prompt** | New / modified agent prompt does not go through `assemblePrompt` (which appends `INJECTION_GUARD`) | `AGENTS.md` §Cross-cutting rules |
| **API binds 127.0.0.1 only** | `listen({ host: ... })` with anything other than `127.0.0.1` / `localhost` | `server/src/platform/local-only.ts` |
| **Secrets off-repo** | Diff contains strings matching `sk-`, `ghp_`, `github_pat_`, `-----BEGIN ... PRIVATE KEY-----`, or a `.env` file is added | `AGENTS.md` §Cross-cutting rules |
| **Score recomputed from survivors** | Code assigns the model's self-reported score without recomputation | `AGENTS.md` §Cross-cutting rules |
| **No keyword denylist for untrusted text** | New code keyword-scans PR body / README / comments to decide trust | `AGENTS.md` §Cross-cutting rules |

**HIGH** (not blocking, but flagged prominently):

| Invariant | Signal |
|---|---|
| Drizzle migration added but `AGENTS.md` note about `pnpm db:migrate` not reflected in the PR description guidance | new file in `server/src/db/migrations/` |
| INSIGHT.md not updated after a > 30-min session touching real engineering surface | branch age > 30 min of editing, no change to any `INSIGHT.md` in the affected module |
| Mixed package manager drift | `package-lock.json` added under `server/` or `client/`, or `pnpm-lock.yaml` under `reviewer-core/` |
| Path-alias bypass | Cross-package import that does not use `@devdigest/shared` or `@devdigest/reviewer-core` |

## Step 4 — Aggregate findings

Each loaded skill contributes findings with its native severity (CRITICAL / HIGH / MEDIUM — see e.g. `react-code-structure/SKILL.md:12`). Normalize to this schema:

```
{ severity, file, line, rule, skill, fix }
```

Deduplicate: if two skills flag the same `file:line` with the same rule family, keep the higher severity.

## Step 5 — Verdict & merge gate

Count by severity. Verdict is:

- `MERGE BLOCKED` — any CRITICAL finding. Refuse to run `gh pr create` or `git push` on the user's behalf. State explicitly which CRITICAL rule blocks and what file.
- `READY — WITH WARNINGS` — ≥ 1 HIGH, zero CRITICAL. Proceed on request; surface the HIGH list.
- `READY TO OPEN PR` — only MEDIUM or clean.

Override: only if the user explicitly says *"proceed anyway"*, *"override block"*, or *"I accept the risk"*. Record the override in the final chat message so it's visible in the transcript.

## Step 6 — Report format

Emit a single Markdown block. Keep it skimmable — this is read before every PR.

```
# PR Self-Review — <branch> vs main

## Scope
- UI files: <count>
  - <path>
- Backend files: <count>
  - <path>
- Shared: <count>
- Infra/docs: <count>

## Skills loaded
- react-best-practices, react-code-structure, next-best-practices
- onion-architecture, fastify-best-practices, drizzle-orm-patterns
- security, typescript-expert
Skipped: react-testing-library (no *.test.* in diff), postgresql-table-design (no migrations), zod (no z. usage)

## Findings
| Severity | File:Line | Skill | Rule | Fix |
| ... |

## Verdict
MERGE BLOCKED — 1 CRITICAL, 2 HIGH, 4 MEDIUM
Blocker: server/src/modules/reviews/service.ts:42 — grounding bypass
```

See [`examples.md`](examples.md) for a filled-in sample report and the full blocking-vs-non-blocking table.

## Non-goals

- **Not a git hook.** Hooks go in `settings.json`; the L06 arc automates this (per `AGENTS.md` §Course arc note). This skill is agent-invoked.
- **Not a test runner.** It reads code, it doesn't execute `pnpm test`, `pnpm typecheck`, or `pnpm lint`. CI owns those.
- **Not a replacement for `/review` or `/security-review`.** Those are richer, post-push commands. This composes the per-domain skills *pre-push*, in the user's local loop.
- **Not a style nag.** Prettier / ESLint findings are out of scope — those are already enforced by local tooling.
- **Does not open the PR itself.** On a clean verdict, it hands control back to the user to run `gh pr create`.
