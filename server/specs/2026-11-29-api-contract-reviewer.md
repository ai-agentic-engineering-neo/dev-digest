# API Contract Reviewer: built-in agent + four seeded skills

Status: implemented
Date: 2026-11-29

## Size & risk
Medium size: one prompt constant and its docs mirror, a fifth agent seed row, four skill rows (about 25 KB of text), test and doc count updates across `server/` and `e2e/`. Well over 150 changed lines.

Low risk: no schema or migration change, no Zod contract or route change, no DI or adapter change. Seed data, prompt text and docs only. One e2e flow (08) needs an adjustment, see Design.

## Context & problem
`API Contract Reviewer` and its skills `breaking-change`, `deprecation-policy`, `response-schema` and `semver-discipline` exist only in the author's dev DB (created in the UI). A fresh checkout (`./scripts/dev.sh` -> `pnpm db:migrate` -> `pnpm db:seed`) does not get them. They should be built-ins.

## Goals & non-goals
Goals:
- Seed the agent (enabled, `openrouter` / `deepseek/deepseek-v4-flash`, `single-pass`, `ci_fail_on: critical`, `repo_intel: true`) with the system prompt copied verbatim from the dev DB.
- Seed the four skills, linked to it with orders 0-3 (`breaking-change`, `deprecation-policy`, `response-schema`, `semver-discipline`), type `security`, source `manual`, bodies copied from the dev DB.

Non-goals:
- `maxdmt16-dev-digest-conventions` (extracted from a real repo) stays out.
- No change to the existing dev DB rows; the seed skips names that exist.

## Design
- `API_CONTRACT_REVIEWER_PROMPT` in `server/src/db/seed-prompts.ts`, mirrored in `docs/agent-prompts/api-contract-reviewer.md` (listed in that folder's README).
- Fifth entry in `seedAgents` (`server/src/db/seed.ts`); docblocks say "five" agents and "twelve" skills.
- Four `SeedSkill` entries in `server/src/db/seed-skills.ts`, each with `links: [{ agent: 'API Contract Reviewer', order, enabled: true }]`.
- **Duplicate body fix.** In the dev DB `breaking-change` and `response-schema` have the identical body ("Response Contract Check"). That body fits `response-schema`, which keeps it verbatim. `breaking-change` gets a new body written for its name: a breaking-change check across the whole public surface (requests, auth, errors, SSE, DB, config as well as responses), classifying Breaking / Risky / Compatible with a safe migration path, deferring to `deprecation-policy`, `semver-discipline` and `response-schema`. It defines no severity scale of its own and defers to the agent's output format (see `server/INSIGHTS.md`). The trailing space in its description is trimmed.
- **Flow 08 ordering.** The `/skills` list is sorted by name, and e2e flow 08 clicks the first card on a short CI viewport. `breaking-change` and `deprecation-policy` sort before `lethal-trifecta`, so the first card is now `breaking-change`. Flow 08 is changed to open `breaking-change` (Config, Preview, Versions) instead of `lethal-trifecta`, and its denominator becomes `3 of 12 enabled`. Security Reviewer's own links are unchanged.

## Affected packages & files
`server/`: `src/db/seed-prompts.ts`, `src/db/seed.ts`, `src/db/seed-skills.ts`, `test/skills.it.test.ts`, `README.md`, `INSIGHTS.md`, `specs/README.md`, this spec.
`docs/agent-prompts/`: `api-contract-reviewer.md` (new), `README.md`.
Root `README.md` (agent count).
`e2e/`: `specs/08-skills.flow.json`, `README.md`, `INSIGHTS.md`, `docs/specs/2026-11-28-skills-flow.md`, `docs/specs/2026-11-28-conventions-flow.md` (counts). `client/` and `.claude/` are untouched by this spec.

## Risks & rollback
- A fifth enabled agent means one more LLM call on "run all" reviews. Accepted, same as the Test Quality Reviewer decision.
- Existing dev DBs: re-seeding adds nothing for names that exist. The dev DB's `breaking-change` body therefore stays the old duplicate until rewritten via the UI / `PUT /skills/:id` (not done here).
- Rollback is trivial: seed data only, no migration.

## Test plan
- Integration: `server/test/skills.it.test.ts` seed test asserts 12 skills, the agent exists and is enabled with `skill_count === 4`, its four links in order (all enabled), Security Reviewer unchanged (6 links, 3 enabled), and re-seeding stays idempotent. `test/integration.it.test.ts` idempotency test still holds unchanged.
- E2E: flow 08 updated as above; verified by `./scripts/e2e.sh`.
- Manual: run the seed twice against a scratch DB and check 5 agents, 12 skills, 4 links on the new agent.

## Open questions
None.
