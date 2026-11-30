# Development Plans

Implementation plans produced by the `planner` agent and executed by the
`implementer` agent (see [../../.claude/agents/README.md](../../.claude/agents/README.md)).

A **spec** (`<module>/specs/M<N>-<feature>.md`) says *what* a feature must do and
its acceptance criteria. A **plan** here says *how* to build it: steps, files,
skills, checks. One plan may cover several modules; it links the spec(s) it implements.

## Naming

`docs/plans/<YYYY-MM-DD>-<slug>.md`, e.g. `2026-11-29-intent-layer.md`.
The date is when the plan was first drafted. One plan per task. A changed plan is
updated in place, not copied.

## Status lifecycle

The status lives in the plan's header line (`Статус: …`).

| Status | Set by | Meaning |
|---|---|---|
| `draft` | planner (always) | Proposed, not yet agreed |
| `approved` | main session, after the user agrees | implementer may execute it |
| `implemented` | main session, after an implementer report with no `BLOCKED` steps (and a test-writer report, if the plan hands off tests) | Code is in the tree |
| `verified` | main session, after `plan-verifier` returns `VERIFIED` **and** `architecture-reviewer` returns `PASS` | Every DoD item and spec AC is `PASS` with evidence; no confirmed introduced CRITICAL/HIGH finding |

`implementer` refuses to run a plan that isn't `approved` and never edits the status.
Reviewers never edit the plan or its status. Their findings are shown to the user first;
fixes go back through `implementer`.

## Who writes what

- **planner** returns the plan as text; it is read-only. If the feature has no spec,
  step 1 of the plan is a `SPEC` step that carries the full spec text.
- **main session** saves the plan here, shows it to the user, and sets the status.
- **implementer** writes code and the spec file from step 1, exactly as given, and
  reports per step. It does not write new tests or docs. The plan hands those to
  `test-writer` and `doc-writer` in its "Передача іншим агентам" section.
- **test-writer** writes only test files and reports requirement → test → evidence.
- **architecture-reviewer / plan-verifier** are read-only, run in parallel on the same
  diff range, and return their reports as text.
- **doc-writer** runs on a `verified` plan, updates module docs, may tick spec AC and set
  the spec `Status:`, and never edits plans.

Plans are committed with the feature branch, so reviewers can check the code
against them.
