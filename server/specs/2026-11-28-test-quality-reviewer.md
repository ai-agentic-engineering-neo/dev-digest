# Test Quality Reviewer: built-in agent + seeded skills

Status: implemented
Date: 2026-11-28

## Size & risk
Medium size: a new prompt constant and its docs mirror, a fourth agent seed row, two new skill rows, a data-model generalization of `SeedSkill.link` to `links`, integration test changes and doc changes. That is well over 150 changed lines across about seven files.

Low risk: no schema or migration change, no Zod contract change, no route change, no DI or adapter change. The change is seed data, prompt text and docs only.

## Context & problem
The course assignment asks for a test-quality reviewing agent with its own linked skills, plus a control experiment: review a PR whose tests cover only the happy path, once without skills and once with them.

DevDigest has no agent today that reviews test quality. General, Security and Performance all look at the implementation, not at the tests that cover it. A PR that adds branches with no test, or tests that cannot fail, passes all three reviewers unchallenged.

## Goals & non-goals
Goals:
- Seed a fourth built-in agent, "Test Quality Reviewer", enabled by default, with a system prompt that finds uncovered branches, missing corner cases, over-mocking and fake or hollow tests.
- Seed two new skills, `test-branch-coverage` and `test-double-smells`, linked only to this agent.
- Keep the existing Security Reviewer link on `test-coverage-nudge` and additionally link it to Test Quality Reviewer.
- Generalize the skill-seed data shape so one skill can link to several agents.

Non-goals:
- The "API Contract" agent mentioned in the course assignment. Out of scope.
- UI for importing a skill. It already exists.
- Any schema, migration or route change. None is needed: this reuses the existing `agents`, `skills` and `agent_skills` tables.

## Design
- New prompt constant `TEST_QUALITY_REVIEWER_PROMPT` in `server/src/db/seed-prompts.ts`, mirrored word for word in `docs/agent-prompts/test-quality-reviewer.md`. It follows the structure and the required conventions (severity rubric, verdict mapping, findings discipline) documented in `docs/agent-prompts/README.md`.
- Fourth entry in the `seedAgents` array in `server/src/db/seed.ts`: name `'Test Quality Reviewer'`, description `'Flags untested branches, missed corner cases, over-mocking and fake tests.'`, `enabled: true`, the same default provider and model as the other three agents, `version: 1`.
- `server/src/db/seed-skills.ts`: the `SeedSkill` interface's singular `link: {order, enabled}`, which implicitly means Security Reviewer, becomes `links: Array<{ agent: string; order: number; enabled: boolean }>`. The `agent` field names the agent by its seeded name. Every existing skill's single Security link moves into `links` unchanged.
- `test-coverage-nudge` gets a second entry, `{ agent: 'Test Quality Reviewer', order: 2, enabled: true }`, alongside its existing Security link.
- Two new always-enabled skills, linked only to Test Quality Reviewer:
  - `test-branch-coverage`: type `rubric`, source `manual`, order 0.
  - `test-double-smells`: type `convention`, source `manual`, order 1.
- The names start with `t`, which matters. The `/skills` list is sorted by name, and `lethal-trifecta` must stay the alphabetically first card, because an e2e flow clicks the first visible card on a short CI viewport. `test-*` names sort after it, so this is safe.
- The seed loop in `server/src/db/seed.ts` that links skills to Security Reviewer through a single hardcoded lookup is generalized. It resolves every agent name referenced across all skills' `links` once into a `Map<name, id>`, then inserts one `agent_skills` row per link entry with `onConflictDoNothing()`. The whole seed stays idempotent.

## Affected packages & files
`server/` only:
- `src/db/seed-prompts.ts`
- `src/db/seed.ts`
- `src/db/seed-skills.ts`
- `test/skills.it.test.ts`
- `test/reviews.it.test.ts`
- `README.md`
- `specs/README.md`
- this spec file

`docs/`:
- `docs/agent-prompts/test-quality-reviewer.md` (new)
- `docs/agent-prompts/README.md`

No `client/` or `e2e/` changes are expected. The e2e flows 03 and 08 assert on Security Reviewer and skill counts that do not change.

## Risks & rollback
- Enabling a fourth agent by default means every "run all" review makes one more LLM call. This costs more and adds latency. It is an accepted, deliberate decision.
- Rollback is trivial because this is seed data. Set `enabled: false` or delete the row. No migration is involved.
- Existing dev DBs are additive-only. Re-running `pnpm db:seed` adds the new agent, skills and links by name matching. Rows already present are untouched.

## Test plan
- Unit: none needed. There is no new logic, only data and prompt text.
- Integration: `server/test/skills.it.test.ts`'s seed test is extended to assert that:
  - the new agent exists and `enabled === true`;
  - its three skill links are `[test-branch-coverage, test-double-smells, test-coverage-nudge]` in that order, all enabled, and `skill_count === 3`;
  - Security Reviewer still has 6 links and 3 enabled;
  - re-seeding stays idempotent.
- E2E: flows 03 and 08 are expected to need no change. They assert on Security Reviewer and skill counts, which are unaffected. This is confirmed by running `./scripts/e2e.sh` after the code lands.
- Manual, deliberately not automated: the control experiment. Review a PR whose tests cover only the happy path, with the agent's skills off and then on. It is a documented manual check.

## Open questions
None. All decisions were made with the user before this plan was written: seed the agent enabled, and link the skills to it.
