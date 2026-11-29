# ADR 0001: Onion architecture for the backend, enforced by dependency-cruiser

**Status:** accepted · **Date:** 2026-11-29 · **Scope:** `server/`, `reviewer-core/`

## Context

The server already had ports (`@devdigest/shared/adapters.ts`), adapters (`src/adapters/*`), a composition root (`platform/container.ts`) and a `routes → service → repository` split in some modules. Nothing enforced the direction of dependencies, and a dependency-cruiser scan found 19 violations: SQL in `pulls`, `polling`, `settings` and `workspace` routes; Drizzle row types in services and domain helpers; a cross-module import. There were also no transactions at all.

## Decision

- The backend follows Onion (ports & adapters). Rings: domain (`@devdigest/shared` contracts, module `helpers`/`constants`/`types`, `reviewer-core`) → ports → application (`service.ts`) → infrastructure (`routes.ts`, repositories, `src/db`, `src/adapters`, jobs, SSE), wired only in `platform/container.ts`. Source dependencies point inward only.
- Module layout stays flat by file role. Repository classes stay concrete; a `ports.ts` interface is added only where a unit test needs a fake.
- The use case owns transaction boundaries; repositories accept a `DbOrTx` executor.
- Rules live in the `onion-architecture` skill (`.claude/skills/onion-architecture`, IDs `OA-*`). The critical ones are enforced by `server/.dependency-cruiser.cjs` in the `architecture` job of `server-unit.yml`.
- Existing violations are recorded in `server/.dependency-cruiser-known-violations.json` and fixed touch-it-fix-it. The baseline only ever shrinks.

## Consequences

- A new import that breaks the rule (Drizzle in a route, an SDK outside `src/adapters`, a row type in a helper, `reviewer-core` → server) fails CI.
- The depcruise CLI needs Node 20/22/24 (not 23); CI pins Node 22.
- Fixing legacy code requires regenerating the baseline in the same PR.
- Remaining legacy refactors are tracked in `docs/improvement-plan.md` and `.claude/skills/onion-architecture/references/migration.md`.

## Follow-up (2026-11-29, v1.1)

- `UnitOfWork` port (`platform/unit-of-work.ts`) + Drizzle implementation (`db/tx.ts`, `container.uow`). Agent create/update/setSkills are now atomic; `agents-atomic.it.test.ts` proves the rollback (previously a failed `setSkills` insert left the agent with no skills).
- `modules/pulls` refactored into the reference layout; the `polling` module was folded into it (`POST /repos/:id/poll`) because `pull_requests` is owned by `pulls`. One PR-sync implementation; the poll path now also stores `opened_at` for new PRs. Baseline 19 → 15.
- Guards: a ratchet (`server/scripts/check-arch-baseline.mjs`) fails CI if the baseline grows vs the base branch or keeps fixed entries; a PostToolUse hook (`.claude/hooks/onion-check.sh`) checks each edited server file.
- Built-in, opt-in **Architecture Reviewer** agent (`docs/agent-prompts/architecture-reviewer.md`) applies the same rules to PR diffs inside DevDigest.
