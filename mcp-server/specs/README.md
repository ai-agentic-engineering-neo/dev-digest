# mcp — specs

One spec per milestone feature, written before the code. A spec here covers this
package's part of the feature: MCP tools, their argument and output schemas, and
the API routes they consume. Lessons go in [`../INSIGHTS.md`](../INSIGHTS.md).

- Name files `M<n>-<feature>.md`.
- Start from [`_template.md`](_template.md).
- Specs are written by the [`spec-creator`](../../.claude/agents/spec-creator.md) agent, plans by the
  `implementation-planner`. Each spec carries a repo-wide `Spec ID: SPEC-NN` (one ID per feature, the same in
  every package's file) and a status `draft → approved → implemented`; specs written before SPEC IDs have none
  and use `built` for implemented.
- The milestone list is the [roadmap in the main README](../../README.md#roadmap).
- When a feature spans packages, each package gets its own spec with the same
  file name, and each links to the others under "Related specs".
- Package architecture is in [`../docs/architecture.md`](../docs/architecture.md);
  cross-package rules are in [`../../docs/architecture.md`](../../docs/architecture.md).

## Index

Add a row when a spec is created.

| Spec | Milestone | Status |
|------|-----------|--------|
| [M4-mcp-server.md](M4-mcp-server.md) | M4 | draft |
| [M4-blast-radius.md](M4-blast-radius.md) | M4 | draft |
