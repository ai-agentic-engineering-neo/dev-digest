# Spec: Skill Evals
Spec ID: SPEC-2026-12-09-skill-evals
Status: draft
Supersedes: None
Modules: server, client, evals (reviewer-core is consumed unchanged; mcp is not affected)

## Problem and user
This spec covers the optional L06 task "eval of own skill". The assignment text (verbatim):
"Додайте в evals/skills/<skill>/ 3–4 реальні кейси для скіла з L02. Поєднуйте механічні checks із
LLM judge лише там, де потрібна семантична оцінка. Навмисно видаліть важливе правило, покажіть
регресію на серії trials і поверніть зелену версію."

The skill under test is the product (portal) skill `test-skill` (id
`7831b4a4-f96c-424d-b420-f69679b5f3c7`, type `custom`, source `manual`, enabled, v1, linked to 1
agent). Its body is a placeholder ("# Rule\nDo something useful :)"), so it has no rule that
could be evaluated or removed. This spec gives it a real body: a diff-review rubric whose findings
can be scored by file and line overlap.

There are two users:
- the developer who tunes the skill text with the `evals/` package (repeat trials, delta between
  versions, LLM judge where needed);
- the DevDigest operator who wants to see in the studio whether a product skill still does its job
  (D7 skill Evals tab).

The two parts share one set of cases. The case files in `evals/skills/test-skill/cases/` are the
single source of truth. The app imports and exports them.

This spec lifts these non-goals of [SPEC-2026-12-09-eval-pipeline](2026-12-09-eval-pipeline.md):
- eval cases owned by skills;
- the skill Evals tab (D7);
- changes to the `evals/` package;
- the "eval of own skill" extra.

The parent spec and [SPEC-2026-12-09-eval-promote-run](2026-12-09-eval-promote-run.md) stay in
force, and nothing in them is rewritten. Agent cases, agent runs, the dashboard and Compare keep
their behaviour.

Design: [2026-12-09-skill-evals.design.md](2026-12-09-skill-evals.design.md) (transcription of the
D7 screenshot). Decisions taken against the mockup:
- The header button "Run on evals" is dropped; "Run all evals" is the only run action (P1).
- Metric tiles are added (P2), together with a host agent selector (P3).
- The per-row Run icon and the Stats tab are out (P5).
- The existing "Versioning" tab keeps its name; D7's "Versions" label is not adopted.
- "Import cases", "Export cases" (P7, P8) and a "Recent runs" list (P9) are added.

Code reality this spec builds on:
- Schema in `server/src/db/schema/eval.ts`:
  - `eval_cases` has `owner_kind skill|agent`, but `agent_id` is NOT NULL and names are unique per
    agent.
  - `eval_datasets` is keyed by agent.
  - `eval_runs` has `agent_id` NOT NULL (cascade) and a partial unique index allowing one running
    run per agent.
  - Skill ownership therefore needs a schema change, generated with `pnpm db:generate`.
- Pure scoring is in `server/src/modules/eval/scoring.ts`. A match means the file is equal after
  stripping `./` and the inclusive line ranges overlap. A `whole_diff` expectation matches any
  finding.
- Expectation shape: `EvalExpectation` = a range expectation `{kind, file, start_line, end_line,
  severity?, category?, title?}` or a `whole_diff` scope. It is defined in both
  `vendor/shared/contracts/eval.ts` copies.
- Skills:
  - `PUT /skills/:id` bumps the skill version when the body changes.
  - Restore is append-only.
  - A link in `agent_skills` means the skill is enabled for that agent.
  - Skills are trusted instructions (server/specs/02-skills.md).
- `SkillPanel` (`client/src/app/skills/_components/SkillsView/_components/SkillPanel/`) has the
  tabs Config, Context, Preview and Versioning, with local tab state.
- `evals/`:
  - `skillTask` loads `SKILL.md` (plus `references/*.md`) only from `.claude/skills/<name>/`.
  - `QualityCase` supports `grounding`, deterministic `checks` (recorded per practice, so
    `eval:repeat` and `eval:delta` report their pass rates) and judge `practices`.
  - `eval:repeat -n N --label X` and `eval:delta A B` exist, and records carry `git_sha` and
    `dirty`.
  - CI runs `pnpm eval:ci` with `ci.env` (Gemini Flash).
- `evals/` uses zod 4 and the server uses zod 3. The packages are independent with no workspace, so
  `evals/` cannot import server code safely.

## Goals / Non-goals
Goals
- A real body for `test-skill`: an async error-handling review rubric with four separately headed
  rules. The same body lives in the product and in `evals/skills/test-skill/SKILL.md`.
- Four real cases as self-contained JSON files in `evals/skills/test-skill/cases/`:
  - three `must_find` cases, one per reporting rule;
  - one "expect no findings" case for the do-not-flag rule.
- In `evals/`:
  - every expectation is scored by a mechanical file and line check;
  - the LLM judge is called only for practices that need semantic judgement;
  - the matching rule equals the server's, pinned by a shared test-vector file.
- A regression demo:
  - green, then broken (rule R3 removed on a temporary commit), then restored;
  - each series is 5 trials on local Haiku;
  - results are recorded in the PR.
- In-app:
  - skill-owned cases;
  - a skill Evals tab with tiles, the case list, the Case Editor, Import, Export and Recent runs;
  - skill eval runs on a chosen host agent, with a frozen snapshot and the existing mechanical
    scoring.

Non-goals
- An LLM judge in the app. App scoring stays mechanical, as in the parent spec.
- Running a single case, "Run on save", a Stats tab, Compare, a trend chart or a dashboard for
  skill runs.
- Turning a finding into a skill case. "Turn into eval case" keeps creating agent cases only.
- The server reading the `evals/` folder from disk. The link is import and export only.
- Syncing the skill body between the product and `evals/` automatically.
- MCP tools for skill evals.
- Evaluating the `.claude/skills/*` harness skills here, and changing the existing
  `evals/skills/unit-testing` cases.
- Seeding `test-skill` through `db:seed`. It exists only in the user's workspace.

## User stories
- US-1: As a developer, I run `pnpm eval:repeat skills/test-skill -n 5 --label green`. I see every
  case pass, with a pass rate for each check and judge practice.
- US-2: As a developer, I remove rule R3 from the skill on a temporary commit, rerun with the label
  `broken`, and see in `eval:delta green broken` that the targeted check dropped. I then restore
  the rule and show with the label `restored` that it is green again.
- US-3: As an operator, I open `test-skill` on the Skills page, go to Evals, import the four case
  files and see them in the list.
- US-4: As an operator, I pick a host agent and click "Run all evals". I watch the progress, then
  see recall, precision, grounding pass rate, cases passed, and the status of each case.
- US-5: As an operator, I create or edit a skill case in the Case Editor and export all cases to
  drop them into `evals/skills/test-skill/cases/`.
- US-6: As an operator, I edit the skill body, rerun, and see the tile deltas against the previous
  run.

## Acceptance criteria (EARS)

The skill body
- AC-01: The product skill `test-skill` (shall) have a body that is a diff-review rubric for async
  error handling. It contains:
  - R1 "Floating promise": flag a promise-returning call whose result is not awaited, returned or
    given a rejection handler.
  - R2 "Swallowed error": flag a `catch` that is empty or only logs, then continues as if the
    operation succeeded.
  - R3 "Rethrow drops the cause": flag a `catch` that throws a new error without passing the
    caught error as `cause`.
  - R4 "Do not flag": a promise explicitly discarded with `void` and given a rejection handler; a
    `catch` that rethrows with `cause` or returns a documented typed failure; pre-existing lines
    the diff does not touch; test files.
  - A "How to report" section: one finding per violation, placed on the line of the offending
    call, `catch` or `throw`.
  - A severity guidance section.

  Its description (shall) be a directive ("Apply when a diff adds or changes async code or error
  handling; check …"), and its name and type stay unchanged.
- AC-02: Each rule R1–R4 (shall) be one self-contained section under its own heading. Removing the
  section removes the rule, and no other section has to change.
- AC-03: `evals/skills/test-skill/SKILL.md` (shall) contain the same body as the product skill.
  Its frontmatter `name` and `description` (shall) equal the product skill's name and description.
- AC-04: The system (shall) not place `test-skill` under `.claude/skills/`. This keeps it out of
  Claude Code skill discovery and out of `pr-self-review`.

Shared case files
- AC-05: Each file matching `evals/skills/test-skill/cases/*.case.json` (shall) be self-contained:
  - a schema version;
  - `name`;
  - `pr_meta` (`title`, `description`);
  - the unified diff inline as text;
  - `expectations` in the app's `EvalExpectation` shape;
  - optional `notes`;
  - optional fields used only by `evals/`: `practices` (judge practices) and `threshold`.

  A file (shall) hold either one case object or an array of case objects.
- AC-06: The folder (shall) contain exactly these four cases. Each diff is a small, realistic
  TypeScript server change.

  | Case | Rule | Expectation |
  |---|---|---|
  | `floating-promise-in-service` | R1 | one `must_find` on the un-awaited call |
  | `swallowed-catch` | R2 | one `must_find` on the `catch` |
  | `rethrow-drops-cause` | R3 | one `must_find` on the `throw` |
  | `intentional-void-and-clean-catch` | R4 | a `whole_diff` `must_not_flag` expectation |
- AC-07: КОЛИ the user imports all four committed case files into `test-skill`, the system (shall)
  report every case as valid against the app's case rules: a parseable diff, each expectation's
  file present in the diff, ranges on new-side hunk lines, at least one expectation, and at most
  1,500 changed lines.

The `evals/` package
- AC-08: ДЕ `evals/skills/<name>/SKILL.md` exists, the evals package (shall) inject that body as
  the skill under test in the candidate condition. It (shall) inject nothing in the baseline
  condition, exactly as for skills in `.claude/skills/`.
- AC-09: ЯКЩО a skill name exists both in `evals/skills/<name>/SKILL.md` and in
  `.claude/skills/<name>/SKILL.md`, ТОДІ the evals package (shall) fail that skill's run with an
  error naming both paths.
- AC-10: The evals package (shall) build one test per case in `evals/skills/test-skill/cases/`.
  Each test's prompt contains:
  - a fixed review instruction asking for findings as JSON with `file`, `start_line`, `end_line`,
    `severity`, `title` and `rationale`;
  - the case diff with explicit new-side line numbers;
  - the PR meta.

  The prompt (shall) contain no expectation, practice, rule id or rule name.
- AC-11: The evals package (shall) give every expectation one deterministic check, recorded under
  its own practice text:
  - a range `must_find` passes when at least one reported finding matches it;
  - a range `must_not_flag` passes when no reported finding matches it;
  - a `whole_diff` `must_not_flag` passes when no finding is reported.

  "Matches" means the same rule as the server: equal file after stripping a leading `./`, and
  overlapping inclusive line ranges.
- AC-12: ЯКЩО the model output cannot be parsed into a findings list, ТОДІ the evals package
  (shall) fail every check of that case with the reason "unparseable output" and skip the judge.
- AC-13: The evals package (shall) call the LLM judge for a case only when that case lists
  `practices`. Practices (shall) cover only semantic properties that a check cannot settle:
  - in `swallowed-catch`: the proposed fix rethrows or returns a typed failure, not just a log
    line;
  - in `rethrow-drops-cause`: the rationale says that the original error is lost.

  `floating-promise-in-service` and `intentional-void-and-clean-catch` (shall) make no judge call.
- AC-14: The match function in `evals/` and the server's scoring match function (shall) both pass
  the same shared test-vector file. Each package runs it in its own hermetic unit tests. Each vector
  holds an expectation, findings and the expected result.
- AC-15: КОЛИ CI runs the existing `pnpm eval:ci` entry, the system (shall) include the
  `test-skill` cases with no change to the workflow file.

Regression demo (n = 5 per label, local subscription, Haiku)
- AC-16: КОЛИ the series labelled `green` runs, every case (shall) pass in at least 4 of 5 trials.
- AC-17: КОЛИ rule R3 is removed from `evals/skills/test-skill/SKILL.md` on a temporary commit and
  the series labelled `broken` runs, the targeted check's pass rate (shall) be at least 40
  percentage points below its `green` rate. The targeted check is the `must_find` check of
  `rethrow-drops-cause`.
- AC-18: КОЛИ R3 is restored by reverting that commit and the series labelled `restored` runs:
  - every case (shall) pass in at least 4 of 5 trials;
  - `SKILL.md` (shall) be byte-identical to the `green` version.
- AC-19: ЯКЩО any record of a label has `dirty: true`, ТОДІ that label (shall) not be used as demo
  evidence, and the series (shall) be rerun on a clean tree.
- AC-20: The PR (shall) include:
  - the three `eval:repeat` summaries;
  - the outputs of `eval:delta green broken` and `eval:delta broken restored`;
  - the git sha and the model of each label.

In-app: skill-owned cases
- AC-21: The client (shall) show the SkillPanel tabs Config, Context, Preview, Evals and
  Versioning, with Evals between Preview and Versioning. There (shall) be no Stats tab and no
  header "Run on evals" button.
- AC-22: The client (shall) show on the Evals tab:
  - tiles for recall, precision, grounding pass rate and cases passed from the skill's latest
    finished run (`succeeded` or `partial`), each with the delta in points against the skill's
    previous finished run;
  - the "Eval cases" header with the badge "X / Y passing" from the latest finished run;
  - the host agent selector and the buttons "Run all evals", "+ New eval case", "Import cases" and
    "Export cases";
  - the case list. Each row has:
    - a status icon (pass, fail, errored, never run);
    - the monospace name;
    - "expected N finding(s), got M";
    - a tag: severity · category, or "expect none";
    - Edit and Delete.

    There is no per-row Run action.
  - "Recent runs".
- AC-23: ЯКЩО the skill has no cases, ТОДІ the Evals tab (shall) show an empty state that explains
  "+ New eval case" and "Import cases". ЯКЩО it has cases but no finished run, ТОДІ the tiles and
  the badge (shall) show "—" and every row "never run".
- AC-24: КОЛИ the user saves a case from "+ New eval case" or Edit, the system (shall) store it as
  a `confirmed` case owned by the skill. It uses the same Case Editor fields and the same validation
  as agent cases (parent spec AC-13 to AC-17).
- AC-25: ЯКЩО a case name already exists among the skill's cases, ТОДІ the system (shall) reject
  the save with 409.
- AC-26: КОЛИ the user deletes a skill case and confirms, the system (shall) leave it out of future
  runs. Past runs (shall) keep their frozen copy.
- AC-27: КОЛИ a skill case is created, edited, deleted or replaced by import, the system (shall)
  increase the skill's dataset version by 1.
- AC-28: The system (shall) never list skill-owned cases among any agent's cases, and never list
  agent-owned cases among a skill's cases.
- AC-29: КОЛИ a skill is deleted, the system (shall) delete its eval cases and its eval runs.

In-app: import and export
- AC-30: КОЛИ the user uploads one or more `*.case.json` files or pastes their JSON, the system
  (shall) show a preview that marks each case `new`, `same`, `changed` or `invalid`, with the field
  and reason for `invalid`. The preview persists nothing.
- AC-31: КОЛИ the user confirms an import, the system (shall), in one transaction:
  - save `new` cases as `confirmed` skill cases;
  - skip `same` cases;
  - skip `changed` cases unless "Replace" is ticked for that case;
  - never save `invalid` cases.

  It then reports the counts of saved, replaced, skipped and invalid cases.
- AC-32: ЯКЩО the pasted or uploaded content is not valid JSON, has an unknown schema version, is
  larger than 1 MB, or holds more than 50 cases, ТОДІ the system (shall) reject it with 422 naming
  the reason, and save nothing.
- AC-33: The system (shall) ignore the evals-only fields (`practices`, `threshold`) on import. It
  (shall) decide between `same` and `changed` by `pr_meta`, diff and expectations only, with cases
  paired by name.
- AC-34: КОЛИ the user clicks "Export cases", the client (shall) download `<skill-name>.cases.json`.
  The file is an array of all the skill's confirmed cases in the case-file format, without
  evals-only fields. Importing that file into the same skill (shall) mark every case `same`.

In-app: skill eval runs
- AC-35: The client (shall) list every agent of the workspace in the host agent selector. The
  default (shall) be the first agent linked to the skill, in alphabetical order. When the skill is
  not linked to any agent, the default (shall) be the first agent alphabetically.
- AC-36: ЯКЩО the workspace has no agents, ТОДІ the client (shall) disable "Run all evals" with
  the hint "Create an agent to host skill evals".
- AC-37: КОЛИ the user clicks "Run all evals", the system (shall) respond 202 with the run id and
  status `running`, after freezing:
  - every confirmed case of the skill and the skill's dataset version;
  - the skill's id, name, description, version and body;
  - the host agent's id, name, version, provider, model, system prompt and strategy;
  - the number of trials.
- AC-38: The system (shall) review each case of a skill run using only:
  - the host's frozen system prompt, model, provider and strategy;
  - the frozen body of the skill under test, as the only skill. Other skills linked to the host are
    not used.
  - the case diff and PR meta.

  No memory, repo-intel, callers, repo map or project context is used.
- AC-39: ПОКИ the skill is disabled, not linked to any agent, or the host agent is disabled, the
  system (shall) still accept skill eval runs.
- AC-40: ЯКЩО any of the following holds, ТОДІ the system (shall) reject the start:
  - the skill has no confirmed cases: 422 `no_eval_cases`;
  - a run for the same skill is running: 409 `eval_run_in_progress` with that run's id;
  - the skill or the host agent is missing or in another workspace: 404;
  - trials are outside 1–5: 422.
- AC-41: ПОКИ a skill run is running, the system (shall) accept agent eval runs for its host agent,
  and the other way round.
- AC-42: The system (shall) apply to skill runs the same behaviour as agent runs for:
  - cancelling (parent spec AC-30);
  - errored cases (AC-31);
  - a missing API key (AC-32);
  - boot-time reaping (AC-33);
  - trials (AC-35);
  - mechanical scoring with no LLM call (AC-38 to AC-45);
  - the rate limit on starting runs (AC-63).
- AC-43: КОЛИ a skill case, the skill or the host agent changes or is deleted after a skill run
  started, the system (shall) keep that run's inputs and results as frozen. ЯКЩО the host agent is
  later deleted, ТОДІ the run (shall) remain, showing the frozen host name and version marked
  "(deleted)".
- AC-44: The client (shall) show "Recent runs" with the 10 latest runs of the skill. Each row shows
  the start time, host agent, skill version, model, cases passed, recall, precision, cost and
  status. ПОКИ a run is running, the client (shall) show "k/N cases" and disable "Run all evals".
- AC-45: The system (shall) leave skill runs out of every agent-level view and action:
  - the Eval Dashboard and its recent runs;
  - agent run history, agent trends and the agent's latest-run tiles;
  - Compare and Promote;
  - "Run all agents".
- AC-46: ЯКЩО a run status or progress request fails, ТОДІ the client (shall) keep the last known
  state, show "Connection lost — retrying" and retry. It (shall) not mark the run as failed.
- AC-47: ЯКЩО a case name, skill name or agent name is longer than its row, ТОДІ the client (shall)
  truncate it with an ellipsis and show the full text in a tooltip. ЯКЩО the case list is longer
  than the panel, ТОДІ the list (shall) scroll inside the panel.

Platform and contracts
- AC-48: The system (shall) scope every skill eval route to the current workspace. An id from
  another workspace (shall) give 404.
- AC-49: The system (shall) validate the params and body of every skill eval route, including
  import, with the shared zod contracts, and reject invalid input with 422 before any handler
  logic.
- AC-50: The system (shall) keep the eval contracts in `server/src/vendor/shared` and
  `client/src/vendor/shared` identical, checked by a test.
- AC-51: The client (shall) render case diffs, PR meta, imported fields and model-produced finding
  text as plain text, never as HTML or executed markdown.
- AC-52: The system (shall) pass imported or edited case diffs and PR meta to the model only through
  the untrusted, delimiter-wrapped prompt slots and `INJECTION_GUARD` that product reviews use.

## Edge cases
| # | Edge case | AC |
|---|---|---|
| E1 | Skill-owned cases while `eval_cases.agent_id` is NOT NULL and per-agent unique names | AC-24, AC-25, AC-28 |
| E2 | Host agent deleted or edited after a skill run | AC-43 |
| E3 | Skill body edited after a run (version bump), or mid-run | AC-22, AC-43, AC-44 |
| E4 | Skill disabled, or linked to no agent; host agent disabled | AC-35, AC-39 |
| E5 | A skill run and an agent run on the same host at the same time; a second run of the same skill | AC-40, AC-41 |
| E6 | Skill runs leaking into agent dashboards, trends, Compare or Promote | AC-45 |
| E7 | Workspace has no agents | AC-36 |
| E8 | Skill has no cases; cases but no finished run | AC-23, AC-40 |
| E9 | Import of invalid JSON, unknown schema, oversize file, too many cases | AC-32 |
| E10 | Import of a case whose name exists: identical or changed | AC-30, AC-31, AC-33 |
| E11 | Import where some cases are invalid (bad diff, file not in diff, range outside hunks) | AC-07, AC-30, AC-31 |
| E12 | Server error midway through an import | AC-31 |
| E13 | Export then reimport (round trip) | AC-34 |
| E14 | Evals-only fields lost on an app round trip | AC-33, AC-34 |
| E15 | Same skill name in `evals/skills/` and `.claude/skills/` | AC-09 |
| E16 | Model output in `evals/` not parseable as findings | AC-12 |
| E17 | Model miscounts line numbers in `evals/` | AC-10, AC-11 |
| E18 | Haiku nondeterminism hides or fakes the regression | AC-16, AC-17, AC-18 |
| E19 | Demo series run on a dirty working tree | AC-19 |
| E20 | Restored body differs from green (accidental edit) | AC-18 |
| E21 | Drift between the product body and `evals/skills/test-skill/SKILL.md` | AC-03 |
| E22 | Drift between the `evals/` and server match functions | AC-14 |
| E23 | Skill deleted | AC-29 |
| E24 | Skill case deleted after runs used it | AC-26 |
| E25 | Status polling fails | AC-46 |
| E26 | Long names; the badge counts more cases than fit on screen | AC-47 |
| E27 | Prompt injection in imported diffs or PR meta; HTML in model output | AC-51, AC-52 |
| E28 | LLM error, missing API key, server restart, or cancel during a skill run | AC-42 |
| E29 | Placeholder body has no rule to remove | AC-01, AC-02 |

Known limitations (deliberate):
- K1: Different harnesses. `evals/` and the app score the same cases under different setups, so
  their numbers are not directly comparable:
  - `evals/` runs through the Claude Agent SDK, or OpenRouter in CI, with the skill as the only
    system prompt and a JSON instruction in the prompt.
  - The app runs through reviewer-core with the host agent's system prompt, the structured output
    schema and the citation gate.
- K2: `evals/` has no citation gate. A finding on a line outside the diff is simply a non-match,
  never an "invalid citation".
- K3: Judge practices and thresholds exist only in the files under `evals/`. A case created in the
  app and exported has mechanical checks only until someone adds practices by hand.
- K4: Five trials per label are indicative only, as the evals README says for n<5 and borderline
  n=5. A 40-point drop means at least 2 of 5 trials flipped.
- K5: R3 was chosen because it is a house rule that a model is unlikely to apply without being told.
  That makes it the rule most likely to show a regression when removed. If the green series already
  flags the dropped cause without R3, the regression will not show, and that outcome is recorded
  as such (see Open questions).
- K6: The scoring limitations L1–L9 of the parent spec apply unchanged to skill runs.

## Module interactions
- Shared case files:
  - `evals/skills/test-skill/cases/*.case.json` are the single source.
  - `evals/` reads them from disk.
  - The app receives them only through upload or paste (AC-30), and returns them through Export
    (AC-34).
  - The server never reads the repo's `evals/` folder.
- evals: a case file → a case builder in the `test-skill` eval folder → `skillTask` with the body
  from `evals/skills/test-skill/SKILL.md` (AC-08). The output is parsed into findings, then:
  - deterministic match checks (AC-11);
  - the judge, only for listed practices (AC-13);
  - `record()` → `results/records.jsonl`, which `eval:repeat` and `eval:delta` read.
- Shared test vectors: one JSON vector file is read by a hermetic test in `evals/` and by a
  hermetic server test, against the server's `scoring.ts` (AC-14). The location is set in the
  plan.
- client SkillPanel Evals tab → hooks in `client/src/lib/hooks/*` → `src/lib/api.ts` → server
  eval module:
  - `GET /skills/:id/eval-cases`, `POST /skills/:id/eval-cases`;
  - `PATCH /eval-cases/:id`, `DELETE /eval-cases/:id`;
  - `POST /skills/:id/eval-cases/import/preview`, `POST /skills/:id/eval-cases/import`;
  - `GET /skills/:id/eval-cases/export`;
  - `POST /skills/:id/eval-runs` (`{host_agent_id, trials?}` → 202);
  - `GET /skills/:id/eval-runs?limit=10`, `GET /eval-runs/:id`, `POST /eval-runs/:id/cancel`.

  The exact route names are fixed in the plan, consistent with the existing eval routes.
- server eval service → skills repository (body, version, links; read-only) + agents and
  `agent_versions` (host config; read-only) → reviewer-core `reviewPullRequest`, once per case and
  trial. It is called with the host's prompt and model and with only the skill under test, through
  the LLM adapter from the DI container (mocked by `server/src/adapters/mocks.ts` in tests). The
  results are scored by the existing pure scoring.
- server boot → the existing eval reaper also marks running skill runs `failed` / `interrupted`.
- Data ownership:
  - The eval module owns `eval_cases`, `eval_datasets`, `eval_runs` and `eval_run_results`.
  - Cases gain a skill owner. Datasets are keyed per owner. Runs gain an owner kind and skill id.
    For a skill run the agent reference means the host and is set to null when the host is
    deleted.
  - "One running run" holds per owner.
  - The migration comes from `pnpm db:generate` only.
- Contracts: the eval case, run, run-start, import preview and result, and export shapes gain the
  owner and host fields. Both `vendor/shared` copies are edited identically after diffing them,
  with a parity test.
- skills module: no new behaviour. The body of `test-skill` is updated through the existing
  `PUT /skills/:id` (UI Config tab), which bumps its version.
- reviewer-core: consumed unchanged. mcp: no change.

## Non-functional requirements
- Scoring stays a pure synchronous function, in both the server and `evals/`. The test vectors are
  hermetic, with no LLM and no DB.
- Skill run cases execute sequentially, like agent runs. The UI shows the case count and trials
  before a run starts.
- Import is capped at 1 MB and 50 cases per request. Case diffs are capped at 1,500 changed lines.
- DB-backed tests are named `*.it.test.ts` and are skipped without Docker. Everything else is
  hermetic. No API keys are needed in any server or client test.
- `evals/` runs locally on the subscription with Haiku. CI uses only `evals/ci.env`, and no
  `model:` pin is added to the skill.
- UI strings go in `client/messages/<locale>/*.json`.
- Secrets only through SecretsProvider. Runs never store keys.
- Migrations are generated with `pnpm db:generate` and applied manually with `pnpm db:migrate`.

## Inputs and provenance
| Input | Source | Trust |
|---|---|---|
| `test-skill` body and description | Written by the developer; stored in the product DB and in `evals/skills/test-skill/SKILL.md` | Trusted as instructions (skills trust model) |
| Case files (`*.case.json`) | Repo files written by the developer | Untrusted in the app (uploaded or pasted); validated |
| Case diffs and PR meta | Inside case files, or pasted or typed in the Case Editor | Untrusted |
| Expectations | Case files or the Case Editor | Trusted after validation |
| Judge practices and thresholds | Case files in `evals/` only | Trusted (developer-authored eval config) |
| Host agent config (prompt, model, provider, strategy) | `agents` / `agent_versions` | Trusted |
| Model output (app runs and `evals/` runs) | LLM provider or subscription | Untrusted; parsed and schema-validated, grounded in the app |
| Judge verdicts | LLM judge in `evals/` | Untrusted; binary, with verbatim evidence quotes (existing judge rules) |
| Shared test vectors | Repo file | Trusted test data |
| Host selection, trials, Replace ticks | User input through zod contracts | Validated |
| Git sha and dirty flag of records | Local git | Informational |

## Untrusted inputs
- Uploaded or pasted case files can be malformed, oversized, or contain prompt-injection text in
  diffs or PR meta:
  - they are size-capped and zod-validated, and the diff is parsed, before anything is stored
    (AC-30, AC-32, AC-49);
  - they reach the model only through `INJECTION_GUARD` slots, with no keyword scanning (AC-52);
  - they are rendered as plain text (AC-51).
- Model output in app runs passes the structured schema and the citation gate. Invalid output makes
  a case `errored`, never a silent pass (AC-42).
- Model output in `evals/` that cannot be parsed fails every check of the case (AC-12). The judge
  sees it only as text to grade.
- Fields used only by `evals/` are ignored by the app (AC-33), so imported content cannot change
  app scoring beyond its expectations.

## Open questions
Answered by the user (rounds 1–2):
- Scope: both parts, linked through shared case files (single source in `evals/`, app Import and
  Export).
- Skill: the product skill `test-skill` keeps its name and gets a real body. Its source of truth for
  `evals/` is `evals/skills/test-skill/SKILL.md`.
- Matching in `evals/`: a small copy of the match rule plus a shared test-vector file.
- Regression demo:
  - n=5 per label (green, broken, restored) on local Haiku;
  - green means at least 80% per case, and a regression means a drop of at least 40 points on the
    targeted check;
  - the rule is removed on a temporary commit and then restored;
  - results go in the PR;
  - CI runs the cases once and is not part of the demo.
- Ownership:
  - skill-owned cases come through a schema change;
  - the host agent is chosen per run;
  - E1–E6 are decided as proposed.
- UX: P1, P2, P3, P5, P7, P8 and P9 are accepted; P4 (with/without-skill lift in the app) and P6
  (skill-body diff Compare) are rejected.
- In-app regression: an optional manual check only. Its only AC is the tile deltas (AC-22).
- SkillPanel: add Evals only, keep "Versioning", no Stats.

Defaults chosen by the spec writer (the user may override them):
- Skill topic: async error handling, rules R1–R4 (AC-01). The rule removed for the demo is R3,
  targeted by `rethrow-drops-cause` (AC-17). If the `broken` series does not drop by 40 points, the
  result is recorded as "no regression shown", and a second attempt removes R2 (targeted by
  `swallowed-catch`). The rule is not rewritten to force the result.
- The skill type stays `custom`, and the name stays `test-skill`.
- The four case names and the split of judge practices (AC-06, AC-13).
- Case-file format: one object or an array per file, diffs inline, and a schema version field
  (AC-05).
- Import caps: 1 MB and 50 cases. Changed cases are skipped unless "Replace" is ticked (AC-31,
  AC-32).
- Host default: the first linked agent alphabetically, otherwise the first agent alphabetically
  (AC-35).
- On a name clash between `evals/skills/` and `.claude/skills/`, the run fails rather than picking
  one (AC-09).
- The demo uses a temporary commit plus a revert commit, so each label has its own git sha.
  Results from a dirty tree are not used (AC-19).
- The body of `test-skill` is pushed to the product by hand through the Config tab. No automatic
  sync is added (AC-03 is checked by comparison).

Residual:
- Where the shared test-vector file lives, and how the server test reaches it across packages: the
  plan decides. The constraint is no cross-package imports, and the file is read as data only.

## Suggested edits outside scope
- `evals/README.md`: document `evals/skills/<name>/SKILL.md` for product skills, the `*.case.json`
  format, and the Import and Export round trip with the app.
- `server/INSIGHTS.md` / `client/INSIGHTS.md` (after implementation): record the final owner model
  of `eval_cases` and `eval_runs` (host agent nullable for skill runs) and that skill runs are
  excluded from agent views.
- `docs/`: a short note in the server eval docs, if any exist, that a skill run uses the host's
  prompt plus only the skill under test.
