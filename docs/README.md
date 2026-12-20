# DevDigest — docs

Repo-level documentation: what spans packages. Anything that belongs to one
package lives in that package's own `docs/` and `specs/`. Project overview and
quick start are in the [main README](../README.md).

## Repo-level

| Doc | Read when |
|-----|-----------|
| [architecture.md](architecture.md) | changing how packages depend on each other, or how a review flows across them |
| [agent-prompts/](agent-prompts/README.md) | editing reviewer system prompts or choosing a model |
| [../TESTING.md](../TESTING.md) | writing tests or touching CI |
| [ci-export.md](ci-export.md) | exporting an agent to GitHub Actions: setup, token permissions, the generated workflow, how CI runs come back |
| [improvement-plan.md](improvement-plan.md) | picking what to fix next: the 2026-11-27 audit of every package against the project skills |
| [plans/](plans/README.md) | building a feature from a Development Plan written by the `implementation-planner` agent from specs written by the `spec-creator` |
| [retros/ledger.md](retros/ledger.md) | seeing what past pipeline runs cost (tokens, cost, duration) and which actions each retro named; appended by the `workflow-retro` skill |
| [decisions/](decisions/README.md) | asking why the code is built a certain way, or recording a significant decision (ADRs) |

## Per package

| Package | README | Docs | Architecture | Specs | Insights |
|---------|--------|------|--------------|-------|----------|
| `server/` | [README](../server/README.md) | [docs](../server/docs/README.md) | [architecture](../server/docs/architecture.md) | [specs](../server/specs/README.md) | [insights](../server/INSIGHTS.md) |
| `client/` | [README](../client/README.md) | [docs](../client/docs/README.md) | [architecture](../client/docs/architecture.md) | [specs](../client/specs/README.md) | [insights](../client/INSIGHTS.md) |
| `reviewer-core/` | [README](../reviewer-core/README.md) | [docs](../reviewer-core/docs/README.md) | [architecture](../reviewer-core/docs/architecture.md) | [specs](../reviewer-core/specs/README.md) | [insights](../reviewer-core/INSIGHTS.md) |
| `mcp-server/` | [README](../mcp-server/README.md) | [docs](../mcp-server/docs/README.md) | [architecture](../mcp-server/docs/architecture.md) | [specs](../mcp-server/specs/README.md) | [insights](../mcp-server/INSIGHTS.md) |
| `e2e/` | [README](../e2e/README.md) | [docs](../e2e/docs/README.md) | [architecture](../e2e/docs/architecture.md) | [specs](../e2e/specs/README.md) | [insights](../e2e/INSIGHTS.md) |

## Where a new document goes

- About one package → that package's `docs/`.
- About a feature to build → the `specs/` of each package it touches.
- About how packages interact → here.
- A significant decision and why it was made (structure, dependencies,
  interfaces, with real alternatives) → an ADR in
  [`decisions/`](decisions/README.md) as `NNNN-<slug>.md`; the docs describing
  current behaviour link to it.
- A lesson learned while working → that package's `INSIGHTS.md`, through the
  `engineering-insights` skill.
- A lasting fact about a package that the code does not show → the Key Facts
  section of the same `INSIGHTS.md`.
- A rule the agent must always follow → the nearest `AGENTS.md`, as one line
  with a pointer to the doc that explains it.
