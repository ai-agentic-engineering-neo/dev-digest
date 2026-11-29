# server specs

Feature and contract specifications for this package, written **before** the code for any change that is medium+ in size or risk. The rule (what counts as medium+) lives in [../CLAUDE.md](../CLAUDE.md) under "Specs & docs".

## Naming and status

- File: `YYYY-MM-DD-<kebab-slug>.md`, e.g. `2026-11-27-findings-severity-filter.md`.
- `Status:` `draft` → `approved` (user agreed) → `implemented`, or `superseded` (link the replacement).

## Template

```md
# <Title>

Status: draft
Date: YYYY-MM-DD

## Size & risk
Why this is medium+ (size, and which risk triggers from CLAUDE.md apply).

## Context & problem

## Goals & non-goals

## Design
Contracts (Zod shapes, routes), data (tables and migrations), flows.

## Affected packages & files

## Risks & rollback

## Test plan
Unit / integration / e2e: what is covered, and what is deliberately not.

## Open questions
```

## Index

- [2026-11-28 — Skills: storage, CRUD, import, agent binding, prompt injection](2026-11-28-skills.md) — `implemented` (owner spec; client and e2e specs link here)
- [2026-11-28 — Test Quality Reviewer: built-in agent + seeded skills](2026-11-28-test-quality-reviewer.md) — `implemented`
- [2026-11-28 — Conventions Extractor](2026-11-28-conventions-extractor.md) — `implemented` (owner spec; client and e2e specs link here)
- [2026-11-29 — API Contract Reviewer: built-in agent + four seeded skills](2026-11-29-api-contract-reviewer.md) — `implemented`
