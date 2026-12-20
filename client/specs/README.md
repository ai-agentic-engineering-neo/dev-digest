# client — specs

One spec per milestone feature, written before the code. A spec here covers this
package's part of the feature: pages, components, hooks and UI states. It states what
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
| [M1-cost-badge.md](M1-cost-badge.md) | M1 | built |
| [M1-severity-filter.md](M1-severity-filter.md) | M1 | built |
| [M1-findings-column.md](M1-findings-column.md) | M1 | built |
| [M2-skills.md](M2-skills.md) | M2 | draft |
| [M2-conventions.md](M2-conventions.md) | M2 | built |
| [M3-intent-layer.md](M3-intent-layer.md) | M3 | built (incl. follow-up: card layout, risk chips) |
| [M3-smart-diff.md](M3-smart-diff.md) | M3 | built |
| [M4-blast-radius.md](M4-blast-radius.md) | M4 | draft |
| [M5-project-context-folder.md](M5-project-context-folder.md) (SPEC-01) | M5 | approved |
| [M5-project-context-page.md](M5-project-context-page.md) (SPEC-02) | M5 | approved |
| [M5-pr-brief.md](M5-pr-brief.md) (SPEC-03) | M5 | approved |
| [M6-eval-dashboard.md](M6-eval-dashboard.md) | M6 | draft (not scheduled; parts superseded by SPEC-04) |
| [M6-eval-pipeline.md](M6-eval-pipeline.md) (SPEC-04) | M6 | implemented |
| [M6-export-to-ci.md](M6-export-to-ci.md) (SPEC-06) | M6 | implemented |
| [M7-multi-agent-review.md](M7-multi-agent-review.md) (SPEC-05) | M7 | implemented |
