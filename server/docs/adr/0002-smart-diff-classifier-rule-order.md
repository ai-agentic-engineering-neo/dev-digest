# ADR 0002: Smart Diff classifier is a deterministic, ordered rule list

**Status:** accepted · **Date:** 2026-11-29 · **Scope:** `server/` (`src/modules/smart-diff/`)

## Context

Smart Diff (`GET /pulls/:id/smart-diff`) groups a PR's files by role so the files that carry the change come first. Many paths match more than one role: a snapshot under `__tests__/`, a skill file under `.claude/`, a README under `e2e/`. The classifier must give one answer per path, work before the first review, and be reusable later (milestone L08) as a pre-filter that decides which files go into a reviewer prompt, so it cannot depend on an HTTP request, the database or a model.

## Decision

- `classifyFile(path)` in `src/modules/smart-diff/helpers.ts` is a pure function over the ordered `ROLE_RULES` in `src/modules/smart-diff/constants.ts`. The first role with a matching pattern wins. A path that matches nothing is `core`. The service never calls an LLM.
- Rule order is `boilerplate` → `tests` → `wiring` → `docs` → `core`. The more specific, lower-value role wins over the more general one:
  - **Snapshots before tests.** `src/__tests__/__snapshots__/x.snap` is `boilerplate`, not `tests`: a generated snapshot is noise even inside a test folder.
  - **`.claude/**` before docs.** `.claude/skills/security/SKILL.md` is `wiring`: agent and skill files configure the tooling, they are not documentation.
  - **`e2e/` before docs.** `e2e/README.md` is `tests`: the whole `e2e/` tree is test code and its notes belong with it.
- Paths are normalized (`\` to `/`, leading `./` or `/` removed) and matched case-sensitively. `dist/` and `build/` match only at the repo root, so `src/dist/a.ts` stays `core`.
- Every role pattern lives in `constants.ts` only. Clients keep a runtime copy of the group order (`SMART_DIFF_ROLE_ORDER` in `client/src/lib/smart-diff.ts`) because `@devdigest/shared` is type-only there.

## Consequences

- The result for a path is predictable and unit-tested (`test/smart-diff-helpers.test.ts`), with no cost and no flakiness from a model.
- Changing the order or a pattern changes group membership and, in L08, which files reach the prompt. Update the test table in the same change.
- The classifier is a heuristic. A file in an unusual layout falls back to `core`, which is the safe side: it stays visible and is reviewed.
- `split_suggestion` in the response is still a placeholder (`too_big: false`, no splits).
