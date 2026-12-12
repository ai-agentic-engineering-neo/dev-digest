# Specs

Feature specs for every module live here, one folder per module:
`specs/<module>/M<N>-<feature>.md` (`<module>` = `server`, `client`,
`reviewer-core`, `e2e`, `mcp`; `M<N>` = the milestone from the
[roadmap](../README.md#roadmap)). A spec says *what* and *why*; the plan in
[docs/plans/](../docs/plans/README.md) says *how*; module docs in
`<module>/docs/` describe what is built. Specs are written by the `spec-creator`
agent ([.claude/agents/spec-creator.md](../.claude/agents/spec-creator.md))
**before** planning, in English, and linked from the PR.

## Rules

- **Spec ID** `SPEC-NN` is numbered across the whole repo (next = highest + 1:
  `rg '^Spec ID: SPEC-' specs`). A feature that touches several modules has one
  spec per module folder, each with its own ID, cross-linked in `Related:`.
- **Status**: `draft` (written by spec-creator) → `approved` (main session, after
  the user agrees; implementation-planner plans only from `approved`) →
  `implemented` (after the plan is verified). A replaced spec becomes
  `superseded by SPEC-NN`, and the new one names it in `Supersedes:`.
- **Acceptance criteria** use EARS, one behaviour per line, numbered `AC-n`
  (plan-verifier and test-writer cite them):
  `The <system> shall …` · `WHEN <trigger>, the <system> shall …` ·
  `WHILE <state>, the <system> shall …` · `IF <unwanted condition>, THEN the <system> shall …` ·
  `WHERE <feature is enabled>, the <system> shall …`.
- **Verification hint**: every AC and NFR ends with `(verify: unit | it | e2e | contract | manual)`,
  the level that proves it most simply (for the planner and test-writer, not a test file).
- **Traceability** is unbroken: `G-n → US-n → AC-n → (verify: …)`. A user story names
  its goal and criteria: `- US-1 As a …, I want …, so that …. (G-1 → AC-1, AC-2)`.
  Every edge case points to an AC or a non-goal, every untrusted input to an AC, and
  every non-ubiquitous AC is referenced by a US, EC, NFR or untrusted input. Large
  rule tables go under `### Reference` at the end of the AC section.
- **Non-functional requirements** address `performance`, `cost`, `security`,
  `compatibility`, `observability`, `testing` (client specs also `a11y`, `i18n`;
  optional `rate-limit`, `usability`): `- NFR-n <category> — <measurable requirement> (verify: …)`,
  or `- NFR-n <category> — n/a: <reason>`. Architecture is not an NFR, it is the plan.
- **Terms** come from [GLOSSARY.md](GLOSSARY.md); a new term is added there with the spec.
- **Revision**: to clarify an `approved` spec without changing a decision, the main
  session sets it back to `draft` and adds header line 6
  `Revision: R<n> · YYYY-MM-DD · <reason>`; after the edit the user approves again.
  Changing a decision is a new spec with `Supersedes:`.
- **Check**: `node .claude/skills/spec-writing/scripts/lint-spec.mjs` (all specs + index;
  `--strict <file>` for a new spec; `--next-id`).
- **What vs how.** The spec-creator writes the spec; the implementation-planner
  takes the `approved` spec as its input and writes the plan. A spec states
  behaviour and how to verify it, usually **without implementation details**
  (no files, classes, functions, hooks, layers, DB columns or migrations, library
  choices, step order: those belong to the plan). A spec may contain:
  - workflow diagrams (Mermaid `flowchart` / `stateDiagram-v2`): user journeys, states and transitions;
  - communication between services and modules (Mermaid `sequenceDiagram`): who calls whom, in which order, sync vs job / SSE, what happens when a party is down;
  - boundary contracts when they are observable behaviour: route and method, meaning of request / response fields, errors, events, limits, the `@devdigest/shared` contract name, MCP tool arguments.

  A constraint the user decided (for example "no model call") is written as an AC
  or NFR, not as an implementation recipe.
- A new spec gets one line under its module in the index below.

## Template

```markdown
# Spec: <Feature name> (<module>)
Spec ID: SPEC-NN
Status: draft
Supersedes: <SPEC-NN (path) | —>
Milestone: M<N> · Related: <SPEC-NN (path), … | —> · Design: <artboard / file / docs/design/<folder>/ | —>

## Problem and user
## Goals / Non-goals
## User stories
## Acceptance criteria (EARS)
## Edge cases
## Non-functional requirements
## Inputs and provenance
## Untrusted inputs
## Open questions
```

The full section guidance is in the spec-creator agent.

## Index

### server

- [M1 — Run Cost Badge](server/M1-run-cost-badge.md) — SPEC-01 · per-run / per-PR cost and tokens
- [M2 — Skills in the product](server/M2-skills.md) — SPEC-04 · skills module, import preview, skills in the review prompt + trace
- [M2 — Conventions Extractor](server/M2-conventions-extractor.md) — SPEC-19 · convention scan (files picked by code, one `conventions` model call, evidence grounded by code with lines and SHA), pending/accepted/rejected candidates kept across re-scans, skills (`convention`, `extracted`) from accepted candidates; `GET /repos/:id/conventions` unchanged
- [M3 — Intent layer](server/M3-intent-layer.md) — SPEC-06 · PR intent from title, description, tickets and linked docs (cheap model, cached by head SHA, untrusted in the review prompt), `GET`/`POST /pulls/:id/intent`
- [M4 — Smart Diff](server/M4-smart-diff.md) — SPEC-08 · file-role classifier + `GET /pulls/:id/smart-diff` (groups, finding lines), never calls a model
- [M4 — Blast Radius](server/M4-blast-radius.md) — SPEC-11 · `GET /pulls/:id/blast` (impact map from the repo-intel index, honest degradation, no model) and `GET /pulls/:id/history` (prior PRs from GitHub)
- [M5 — Project Context](server/M5-project-context.md) — SPEC-13 · list and read the repo's Markdown documents, attach them to agents or skills, add them to the run prompt as untrusted context with skip-and-record in the trace
- [M5 — Onboarding Generator](server/M5-onboarding-generator.md) — SPEC-15 · repo-level facts in the repo-intel index, five-section onboarding tour with one structured model call, deterministic skeleton with honest status, `GET`/`POST /repos/:id/onboarding` (background job, stale, cost log)
- [M5 — PR Why + Risk Brief](server/M5-pr-brief.md) — SPEC-17 · `GET`/`POST /pulls/:id/brief`: one `risk_brief` model call over precomputed facts (no diff code, 8,000-token budget), input provenance and status, grounded risks and review focus, cache by head SHA with stale
- [M6 — Eval Pipeline](server/M6-eval-pipeline.md) — SPEC-21 · eval cases from accepted / dismissed findings (frozen diff, `must_find` / `must_not_flag`, dataset version), `POST /agents/:id/eval-runs` on a frozen snapshot of cases and config (background job, no intent or repo-intel), mechanical scoring by file and line overlap with no model, run history, compare and dashboard, `pnpm verify:l06`

### client

- [M1 — Run Cost Badge](client/M1-run-cost-badge.md) — SPEC-02 · per-run / per-PR cost and tokens
- [M1 — Severity counters & filter](client/M1-severity-filter.md) — SPEC-03 · per-run findings counters with click-to-filter
- [M2 — Skills in the product](client/M2-skills.md) — SPEC-05 · Skills page, editor, import modal, agent Skills tab, trace skills block
- [M2 — Conventions Extractor](client/M2-conventions-extractor.md) — SPEC-20 · Conventions page (SKILLS LAB nav, all scan states, candidate cards with GitHub evidence, accept/reject/undo/edit, bulk, filter) and the Create skill modal (pick accepted candidates, editable merged body, off by default)
- [M3 — Intent layer](client/M3-intent-layer.md) — SPEC-07 · PR Brief INTENT card (scope, risks, confidence, sources, stale/inferred), trace Intent block
- [M4 — Smart Diff](client/M4-smart-diff.md) — SPEC-09 · Files changed grouped by role, finding markers and inline finding comments
- [M4 — Blast Radius](client/M4-blast-radius.md) — SPEC-12 · Overview block: impact summary, collapsible tree / SVG graph, degraded badge + Resync, prior PRs
- [M5 — Project Context](client/M5-project-context.md) — SPEC-14 · Project Context page (Markdown tree, read-only preview, tokens, Agents / Skills attach tabs) and trace "Specs read" with skipped reasons
- [M5 — Onboarding Generator](client/M5-onboarding-generator.md) — SPEC-16 · Onboarding Tour page (nav `g o`, all states, five sections, status badge + recovery action, cost header, Copy as Markdown)
- [M5 — PR Why + Risk Brief](client/M5-pr-brief.md) — SPEC-18 · Overview PR Brief block (Generate / refresh, summary, risk areas, review focus, "Generated without", stale, errors) and the `?tab=diff&file=&line=` deep link to Files changed
- [M6 — Eval Pipeline](client/M6-eval-pipeline.md) — SPEC-22 · "Add to eval set" on finding cards with the eval case modal (review, edit, confirm), agent Evals tab (cases, metric cards, run with progress, history, Compare view with prompt diff), Eval Dashboard in SKILLS LAB

### mcp

- [M4 — devdigest-mcp](mcp/M4-devdigest-mcp.md) — SPEC-10 · local stdio MCP server: five tools over the DevDigest API (`list_agents`, `run_agent_on_pr`, `get_findings`, `get_conventions`, `get_blast_radius`); adds `GET /runs/:id` and `GET /repos/:id/conventions` to the server

### reviewer-core

_No specs yet._

### e2e

_No specs yet._
