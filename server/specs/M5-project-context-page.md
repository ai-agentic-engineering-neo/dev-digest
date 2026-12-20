# Spec: Project Context Page (server) | Spec ID: SPEC-02 | Status: approved

Supersedes: [SPEC-01](M5-project-context-folder.md) — its non-goal "'Used by N agents' (deferred)"
Milestone: M5 · Related specs: [client](../../client/specs/M5-project-context-page.md); builds on the routes and
tables of [SPEC-01 server](M5-project-context-folder.md)
Design: session image `9.png` (Project Context page); analysed in the client spec

Written by the `spec-creator` agent (rules: [`.claude/agents/spec-creator.md`](../../.claude/agents/spec-creator.md)).
Status moves draft → approved (by the user, with no open clarification left) → implemented.
A spec describes behaviour and limits, not implementation. One to three pages.

## Problem and why

SPEC-01 lists a repository's documents and attaches them to agents and skills, but nothing answers "which agents
use this document". The new Project Context page (client spec) shows "Used by N agents" and the list of those
agents, so the server must report them. Everything else the page needs (`GET /repos/:id/context`,
`GET /repos/:id/context/file`, `server/src/modules/project-context/routes.ts:12`) exists and does not change.

## Goals / Non-goals

- Goal: the document listing reports, per document, the agents that use it for that repository.
- Non-goal: any write: editing, creating, uploading, deleting or renaming documents, folders, or storing document
  text (declined by the user, 2026-12-06). Documents stay read from the clone's working tree as in SPEC-01.
- Non-goal: coverage score, indexing or chunking of documents (declined by the user).
- Non-goal: a new MCP tool.

## User stories

- US-1 As an agent author, I want to see how many and which agents use a document in this repository, so that I know
  whose reviews a change to it affects.

## Acceptance criteria (EARS)

- AC-1 WHEN `GET /repos/:repoId/context` is called, the context route SHALL return with each document the agents of
  the workspace whose effective documents for that repository contain its path, each with id and name, and their
  count.
  Verify: it — agent A attaches `docs/a.md` for repo R; listing of R reports A (id, name) for `docs/a.md`, count 1.
- AC-2 The context route SHALL count an agent that inherits a document through an enabled skill link.
  Verify: it — agent links skill S (enabled), S attaches `docs/a.md` for R; agent reported for `docs/a.md`.
- AC-3 The context route SHALL count an agent once for a document it both attaches and inherits from one or more skills.
  Verify: it — agent attaches `docs/a.md` and links two skills that attach it; count 1, agent listed once.
- AC-4 The context route SHALL NOT count an agent through a skill link that is disabled for it.
  Verify: it — disabled link to a skill attaching `docs/a.md`; count 0.
- AC-5 The context route SHALL NOT count an attachment made for another repository.
  Verify: it — agent attaches `docs/a.md` for repo S; listing of R reports count 0.
- AC-6 The context route SHALL return a count of 0 and an empty agent list for a document no agent uses.
  Verify: route — no attachments; every document has count 0, `[]`.
- AC-7 IF the repository has no clone, THEN the context route SHALL keep answering as SPEC-01 AC-7 (empty list,
  reason `no_clone`), with no used-by data.
  Verify: it — repo with `clone_path` null; body unchanged from SPEC-01.
- AC-8 IF a skill is disabled (`skills.enabled = false`), THEN the context route SHALL NOT count an agent through
  that skill's documents, even when the agent's link to the skill is enabled.
  Verify: it — agent links skill S with the link enabled, S disabled, S attaches `docs/a.md` for R; count 0.

The agent list of each document is sorted on the server by name, ignoring case, then by id.

## Edge cases

- Same document attached directly and through skills → AC-3. Disabled skill link → AC-4 (same rule as the run,
  SPEC-01 AC-17). Disabled skill with an enabled link → AC-8: "Used by" matches what a run reads, and the run drops
  disabled skills (`SkillsService.effectiveSkills` → `enabledByIds`, `server/src/modules/skills/service.ts:91`,
  `:94`). Other repository → AC-5. Unused document → AC-6. No clone → AC-7.
- A disabled agent (`agents.enabled = false`, `server/src/db/schema/agents.ts:33`) still counts: the accepted rule is
  effective documents, not enabled agents only.
- An attached path no longer in the listing has no row, so it is reported nowhere (SPEC-01 client AC-12 shows it
  as missing in the editor).
- An agent or skill deleted → its attachments cascade (`server/src/db/schema/agents.ts:83`), so it stops counting.

## Non-functional

- Performance: `GET /repos/:repoId/context` stays within SPEC-01's 2 s on a clone of 10,000 files; the used-by lookup
  uses a fixed number of queries per request, not one per document.
- Cost: 0 LLM calls.

## Inputs (provenance)

- Used-by `[deterministic: DB — agent_context_docs, skill_context_docs, agent_skills.enabled (SPEC-01 tables)]`;
  agent names `[deterministic: agents table]`.
- Effective-document rule `[reused: SPEC-01 AC-17]`. 0 LLM calls.

## Untrusted inputs

None new. Document paths and titles stay repository text as in SPEC-01; agent names are the workspace's own data.

## Module interactions

- `project-context` adds the used-by lookup to its listing use case. It reads agent attachments, skill attachments
  and enabled skill links through ports owned by the agents and skills modules (each module writes only its own
  tables), wired in the container. No table is added or changed.
- Contract: `ContextDocument` (`server/src/vendor/shared/contracts/platform.ts:283`) gains the used-by agents and
  count, in both `@devdigest/shared` copies.

```mermaid
sequenceDiagram
  participant UI as Client page
  participant PC as project-context
  participant AG as agents port
  participant SK as skills port
  UI->>PC: GET /repos/:repoId/context
  PC->>PC: list documents (SPEC-01)
  PC->>AG: direct attachments + enabled skill links for repo
  PC->>SK: skill attachments for repo
  PC-->>UI: documents with used-by agents and count
```

## Design review

Full table in the client spec. Server-relevant: used-by counts effective documents per repository (Q3, accepted);
editing, new file, new folder and upload declined (Q1, Q2) — no write routes.

## Traceability

| AC | User story | Source | Verify |
|---|---|---|---|
| AC-1 | US-1 | `9.png` "Used by 3 agents"; answer Q3 | it |
| AC-2 | US-1 | answer Q3 (effective documents) | it |
| AC-3 | US-1 | answer Q3 (each agent once); SPEC-01 AC-17 | it |
| AC-4 | US-1 | SPEC-01 AC-17 (disabled link excluded) | it |
| AC-5 | US-1 | answer Q3 (per repository) | it |
| AC-6 | US-1 | edge: unused document | route |
| AC-7 | US-1 | edge: no clone; SPEC-01 AC-7 | it |
| AC-8 | US-1 | planner review; user decision 2026-12-06; `skills/service.ts:91` | it |

## [NEEDS CLARIFICATION]

- none

## Changelog

- 2026-12-06 — created (draft) from the change request lifting SPEC-01's page, editing and used-by non-goals.
- 2026-12-06 — applied the user's answers: editing, new file, new folder and upload removed (out of scope), so no
  write routes or storage; used-by counts effective documents per repository, each agent once (Q3). All markers
  closed (still draft).
- 2026-12-06 — amendments from the implementation-planner's review, decided by the user (status stays approved):
  AC-8, documents of a disabled skill do not count even through an enabled link; the agent list is sorted on the
  server by name (case-insensitive), then id.
- 2026-12-06 — approved by the user (disabled agents count in "Used by", as drafted).
