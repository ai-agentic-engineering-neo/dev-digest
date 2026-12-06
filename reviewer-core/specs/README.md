# reviewer-core — specs

One spec per milestone feature, written before the code. A spec here covers this
package's part of the feature: prompt slots, gates and pipeline changes in the engine. It states what
will be built and how we will know it works; lessons go in
[`../INSIGHTS.md`](../INSIGHTS.md).

- Name files `M<n>-<feature>.md`, for example `M1-cost-badge.md`.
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
| [grounding-model-findings.md](grounding-model-findings.md) | — (audit BE-3) | built |
| [M2-skills.md](M2-skills.md) | M2 | draft |
| [M3-intent-layer.md](M3-intent-layer.md) | M3 | built (incl. follow-up: risk areas in prompt) |
| [M5-project-context-folder.md](M5-project-context-folder.md) (SPEC-01) | M5 | approved |
