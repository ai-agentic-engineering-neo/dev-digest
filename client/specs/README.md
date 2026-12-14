# client/specs

One file per feature or task brief: goal, scope, acceptance criteria, and
decisions. Name them `NN-short-name.md`. Link from here, not from CLAUDE.md,
so specs load only when relevant.

## Index
- [SPEC-2026-12-03-project-context — Project Context (cross-module)](../../specs/2026-12-03-project-context.md): Project Context page, agent and skill Context tabs, token counts, trace drawer section.
- [SPEC-2026-12-03-onboarding-tour — Onboarding Tour (cross-module)](../../specs/2026-12-03-onboarding-tour.md): Onboarding Tour page, mermaid diagram, skeleton and stale banners, Share split button.
- [SPEC-2026-12-04-pr-brief — PR Brief (cross-module)](../../specs/2026-12-04-pr-brief.md): PR Brief card on Overview, Brief risks, Review focus, stale badge, verdict banner, deep link to file and line on Files changed.
- [SPEC-2026-12-09-eval-pipeline — Eval Pipeline (cross-module)](../../specs/2026-12-09-eval-pipeline.md): "Turn into eval case" on FindingCard, Case Editor, AgentEditor Evals tab, Eval Dashboard and agent detail page, Compare modal, trend chart.
- [SPEC-2026-12-09-eval-promote-run — Promote a run's system prompt (cross-module)](../../specs/2026-12-09-eval-promote-run.md): "Promote vX" buttons in the Compare modal, "Current config" state, confirm dialog with prompt diff, success toast with Run eval and Copy prompt.
- [SPEC-2026-12-09-skill-evals — Skill Evals (cross-module)](../../specs/2026-12-09-skill-evals.md): SkillPanel Evals tab (tiles, case list, host agent selector, Run all evals, Import/Export cases, Recent runs), Case Editor for skill cases.
- [SPEC-2026-12-14-agent-ci-export — Export review agent to CI (cross-module)](../../specs/2026-12-14-agent-ci-export.md): "Add to CI" button and Export to CI wizard on `ExportWizardSteps`, editable workflow preview, zip download, agent CI tab (installations, Fail CI on, Update CI config), CI Runs page with Refresh and filters.
- [SPEC-2026-12-14-multi-agent-review — Multi-Agent Review (cross-module)](../../specs/2026-12-14-multi-agent-review.md): "Pick agents to run" picker replacing RunReviewDropdown, Multi-Agent Review sidebar item, Configure run page, Columns / Tabs results with live statuses, "also found by" chips, grouped cards on the PR Findings tab, "Where agents disagree", Grounding gate section in RunTraceDrawer.
