# Spec: Promote a run's system prompt from the Compare modal
Spec ID: SPEC-2026-12-09-eval-promote-run
Status: approved 2026-12-09
Supersedes: None
Modules: server, client (reviewer-core and mcp are not affected)

## Problem and user
A DevDigest operator tunes a review agent and compares two eval runs in the Compare modal of the
agent eval detail page (`/eval/agents/:id`). When one run's system prompt scored better, they want
to make that prompt the agent's current prompt in one step. That includes rolling back to an older
prompt after a regression. Today they have to copy the prompt from the diff by hand into the
AgentEditor.

This spec is a follow-up to [SPEC-2026-12-09-eval-pipeline](2026-12-09-eval-pipeline.md). It lifts
the non-goal "Promote vN" (restoring an old config) listed there. The parent spec stays in force;
nothing in it is rewritten.

Design: D4 "Compare modal" in [2026-12-09-eval-pipeline.design.md](2026-12-09-eval-pipeline.design.md)
(buttons "Close" and "Promote v7"). No other mockup exists. The confirm dialog, the success toast and
the disabled state are specified here without a design.

Code reality this spec builds on:
- `eval_runs` freezes `agent_version`, `provider`, `model` and `strategy` as columns. The JSON snapshot
  holds `system_prompt`, the enabled skills (id, name, version, body) and the cases
  (`server/src/modules/eval/service.ts` `createRun`, `types.ts` `RunSnapshot`).
- `PUT /agents/:id` (`server/src/modules/agents/routes.ts`) updates an agent. The repository bumps
  `agents.version` and writes an immutable `agent_versions` row only when a field really differs
  (`isConfigChange`). It writes no new version when the value is unchanged.
- A running eval run never sees later agent edits; its inputs are frozen (parent AC-28).
- Root `CLAUDE.md`: agent prompts live in `docs/agent-prompts/*.md` AND in the DB; the DB is the
  runtime truth.
- `CompareModal` (`client/src/app/eval/agents/[id]/_components/AgentEvalDetail/_components/CompareModal/`)
  currently has only a "Close" button. It reads both runs' `system_prompt` from `GET /eval-runs/:id`.

## Goals / Non-goals
Goals
- A "Promote vX" button in the Compare modal for each compared run whose frozen system prompt
  differs from the agent's current system prompt. This allows rolling back to the older run.
- Promote writes only the run's frozen system prompt to the agent. This creates a new agent version
  through the existing versioning.
- A confirm dialog before writing, and a toast afterwards with a "Run eval" action.
- A server endpoint that reads the prompt from the frozen snapshot. The client never sends prompt
  text.

Non-goals
- Restoring provider, model, strategy, skill links, skill bodies, `output_schema`, `ci_fail_on`,
  `repo_intel`, name, description or the enabled flag.
- Storing "restored from vK" in the database (no schema change, no migration).
- Writing or syncing `docs/agent-prompts/*.md` from the server or the client.
- Promote from the Recent runs table, the Eval Dashboard or the AgentEditor (P6 rejected).
- Promote from any other agent's runs, or across workspaces.
- An MCP tool for promote.
- Undoing a promote. The user can promote the other run instead.

## User stories
- US-1: As a user comparing v6 and v7 of an agent where v7 is better and not yet current, I click
  "Promote v7", confirm, and the agent's prompt becomes v7's prompt as a new agent version.
- US-2: As a user who sees that the latest version regressed, I click "Promote v6" on the older run
  and roll the prompt back.
- US-3: As a user who just promoted, I click "Run eval" in the toast to check the new version.
- US-4: As a user, I copy the promoted prompt so I can update the matching
  `docs/agent-prompts/*.md` file myself.

## Acceptance criteria (EARS)

Button visibility and state
- AC-01: КОЛИ the Compare modal has loaded both runs and the agent, the system (shall) show, next to
  "Close", one "Promote v{agent_version}" button for each of the two runs.
- AC-02: ЯКЩО a compared run's frozen system prompt is identical to the agent's current system
  prompt, ТОДІ the system (shall) show that run's button as disabled with the label "Current config".
- AC-03: ЯКЩО a compared run's status is not `succeeded` or `partial`, ТОДІ the system (shall) not
  show a Promote button for that run.
- AC-04: ЯКЩО both compared runs have identical frozen system prompts, ТОДІ the system (shall) show
  one Promote button only, for the newer run, labelled with its agent version.
- AC-05: ПОКИ the agent or either run is loading, or the agent request failed, the system (shall)
  show no enabled Promote button.

Confirmation
- AC-06: КОЛИ the user clicks an enabled "Promote vX" button, the system (shall) open a confirm
  dialog that shows:
  - the agent name, its current version and the run's agent version;
  - a line diff from the agent's current system prompt to the run's frozen system prompt;
  - the note "Only the system prompt is changed. Provider, model, strategy and skills stay as they
    are now.";
  - the buttons "Cancel" and "Promote".
- AC-07: ЯКЩО the agent's current provider, model or strategy differs from the promoted run's frozen
  values, ТОДІ the confirm dialog (shall) list each differing field as "run: <value> / current:
  <value>" and state that the eval results of vX were measured with the run's values.
- AC-08: ПОКИ an eval run of the agent has status `running`, the confirm dialog (shall) show the note
  "An eval run is in progress; it keeps using the previous version." and still allow Promote.
- AC-09: КОЛИ the user clicks "Cancel" in the confirm dialog, the system (shall) close the dialog
  and change nothing.

Server behaviour
- AC-10: КОЛИ the server receives `POST /eval-runs/:id/promote` with `{ expected_agent_version }` for
  a finished run of an agent in the current workspace, the system (shall):
  - set the agent's system prompt to the run's frozen system prompt;
  - leave every other agent field and the skill links unchanged;
  - increase the agent version by exactly 1 and record the new config in `agent_versions`, as any
    prompt change through `PUT /agents/:id` does;
  - respond 200 with `agent_id`, `agent_version_before`, `agent_version_after` and
    `restored_from_version` (the run's agent version).
- AC-11: The system (shall) take the promoted prompt only from the run's stored snapshot. The request
  body (shall) accept no prompt text or other config field.
- AC-12: ЯКЩО the run's frozen system prompt equals the agent's current system prompt, ТОДІ the
  system (shall) respond 409 `already_current` and create no new agent version.
- AC-13: ЯКЩО `expected_agent_version` differs from the agent's current version, ТОДІ the system
  (shall) respond 409 `agent_changed` with the current version and change nothing.
- AC-14: ЯКЩО the run's status is `running`, `cancelled` or `failed`, ТОДІ the system (shall)
  respond 422 `run_not_promotable` and change nothing.
- AC-15: ЯКЩО the run does not exist, belongs to another workspace, or its agent no longer exists,
  ТОДІ the system (shall) respond 404.
- AC-16: ЯКЩО the path id is not a uuid or the body does not match the contract (missing,
  non-integer or non-positive `expected_agent_version`, or unknown fields), ТОДІ the system (shall)
  respond 422 before any handler logic.
- AC-17: ПОКИ an eval run of the agent has status `running`, the system (shall) still accept the
  promote. The running run's snapshot, results and recorded agent version (shall) stay unchanged.
- AC-18: The system (shall) apply the version check, the prompt update and the version record
  atomically. Of two concurrent promotes carrying the same `expected_agent_version`, at most one
  (shall) succeed and the other (shall) get 409 `agent_changed`.
- AC-19: The system (shall) rate-limit `POST /eval-runs/:id/promote` to at most 5 requests per minute.
- AC-20: КОЛИ a promote succeeds, the system (shall) not write, create or change any file under
  `docs/agent-prompts/`.

Client after the request
- AC-21: ПОКИ the promote request is in flight, the client (shall) disable both Promote buttons and
  the dialog's "Promote" button and show a busy indicator.
- AC-22: КОЛИ a promote succeeds, the client (shall):
  - close the confirm dialog and the Compare modal;
  - show a toast "<agent name> is now v{agent_version_after} (restored from v{restored_from_version})"
    with the actions "Run eval" and "Copy prompt", and the note "docs/agent-prompts is not updated
    automatically";
  - refresh the agent, its versions, its eval runs and the Eval Dashboard data, so the new version
    appears without a page reload.
- AC-23: КОЛИ the user clicks "Run eval" in the success toast, the system (shall) start an eval run
  for that agent with trials 1, under the same rules and errors as the parent spec's run start
  (`no_eval_cases` 422, `eval_run_in_progress` 409, rate limit), and show any such error as a toast.
- AC-24: КОЛИ the user clicks "Copy prompt" in the success toast, the client (shall) copy the
  promoted system prompt as plain text to the clipboard. ЯКЩО the clipboard is unavailable, ТОДІ the
  client (shall) say that copying failed.
- AC-25: ЯКЩО the server responds 409 `agent_changed`, ТОДІ the client (shall) keep the modal open,
  show "The agent was changed since you opened this comparison", refetch the agent and recompute the
  button states.
- AC-26: ЯКЩО the server responds 409 `already_current`, ТОДІ the client (shall) show that run's
  button as "Current config" after refetching the agent.
- AC-27: ЯКЩО the promote request fails with a network error, a 5xx, 404 or 422, ТОДІ the client
  (shall) keep the modal open, show the error message, and leave the agent data as last loaded.
- AC-28: The client (shall) render the prompt diff and the copied prompt as plain text, never as HTML
  or executed markdown.
- AC-29: ЯКЩО a prompt line in the confirm diff is longer than the dialog width, ТОДІ the client
  (shall) wrap it. ЯКЩО the diff is taller than the dialog, ТОДІ the client (shall) scroll it inside
  a fixed-height area.

Contracts
- AC-30: The system (shall) define the promote request and response shapes in the eval contract,
  identical in `server/src/vendor/shared` and `client/src/vendor/shared`, checked by the existing
  parity test.

## Edge cases
| # | Edge case | AC |
|---|---|---|
| E1 | The run's prompt is already the agent's current prompt | AC-02, AC-12, AC-26 |
| E2 | Both compared runs have the same prompt | AC-04 |
| E3 | The older run is the better one (rollback) | AC-01, US-2 |
| E4 | The run is cancelled, failed or running (opened from stale data) | AC-03, AC-14 |
| E5 | The run or agent is deleted, or belongs to another workspace | AC-15 |
| E6 | The agent was edited in the AgentEditor after the modal opened | AC-13, AC-25 |
| E7 | Two promotes race | AC-18 |
| E8 | An eval run of the agent is running | AC-08, AC-17 |
| E9 | The current provider, model or strategy differs from the run's, so the promoted prompt runs with a different model than the one measured | AC-07 |
| E10 | A client tries to send its own prompt text through promote | AC-11, AC-16 |
| E11 | Invalid id or body | AC-16 |
| E12 | Repeated clicks | AC-19, AC-21 |
| E13 | Network or server error during promote | AC-27 |
| E14 | The docs file no longer matches the DB after promote | AC-20, AC-22, AC-24 |
| E15 | Very long prompts or long lines in the diff | AC-29 |
| E16 | The prompt contains HTML or markdown | AC-28 |
| E17 | "Run eval" from the toast hits no cases or a running run | AC-23 |
| E18 | The clipboard is unavailable | AC-24 |
| E19 | Agent or run still loading, or agent request failed | AC-05 |

## Module interactions
- client CompareModal → a new mutation hook in `client/src/lib/hooks/eval.ts` → `src/lib/api.ts` →
  `POST /eval-runs/:id/promote` with `{ expected_agent_version }`. On success the hook invalidates
  the agent, agent-versions, eval-runs and eval-dashboard query keys. The modal also reads the
  current agent (existing agents hook) to compute button states (AC-01 to AC-05) and reads both run
  details (existing `useEvalRun`) for the prompts.
- client toast "Run eval" → the existing run-start hook → `POST /agents/:id/eval-runs` (parent spec).
- server eval routes (`server/src/modules/eval/routes.ts`) → eval service: loads the run (workspace
  scoped) with its status and frozen `system_prompt`, then calls the agents module to update only
  `system_prompt` with a version guard. The agents module keeps ownership of `agents` and
  `agent_versions`. The eval module does not write those tables directly; the versioning stays in
  the agents repository (`isConfigChange` / `snapshotVersion`). A compare-and-set on the expected
  version, or a row lock, gives the atomicity of AC-18.
- Contracts: add `EvalPromoteBody` (`expected_agent_version: int > 0`, strict) and
  `EvalPromoteResult` (`agent_id`, `agent_version_before`, `agent_version_after`,
  `restored_from_version`) to `contracts/eval.ts` in both `vendor/shared` copies. Add the error codes
  `already_current`, `agent_changed` and `run_not_promotable`.
- reviewer-core: no change. mcp: no change. `docs/agent-prompts/`: not touched.
- Data ownership: no new tables or columns. `eval_runs` is read only; `agents` and `agent_versions`
  are written only through the agents module.

## Non-functional requirements
- No migration and no schema change.
- Promote makes no LLM, GitHub or other network call.
- Server tests are hermetic with mocks, except tests of the atomic version check (AC-18), which are
  `*.it.test.ts`.
- Client tests: vitest + jsdom with `fetch` mocked, covering the button states (AC-01 to AC-05), the
  confirm dialog, success and the 409 paths.
- UI strings go in `client/messages/en/eval.json`.
- The endpoint is rate-limited (AC-19).

## Inputs and provenance
| Input | Source | Trust |
|---|---|---|
| Run id | URL path from the client | Validated (uuid, workspace scoped) |
| `expected_agent_version` | Client, from the agent it last loaded | Validated (zod); used only as a guard |
| Frozen system prompt | `eval_runs.snapshot.system_prompt`, copied from the user-configured agent at run start | Trusted (user-authored config) |
| Run status and agent version | `eval_runs` | Trusted (server-written) |
| Current agent config | `agents` | Trusted |
| User clicks (Promote, Confirm, Run eval, Copy) | Client | User intent |

## Untrusted inputs
- No new untrusted content enters the system. The promoted prompt comes only from the server's own
  snapshot and never from the request body (AC-11), so a client cannot inject an arbitrary prompt
  through this route.
- The prompt is user-authored but rendered as plain text in the diff and copied as plain text
  (AC-28), in case it contains HTML or markdown.
- Request params and body are zod-validated before the handler (AC-16).

## Open questions
Decisions from the user (round 1):
- Promote restores the system prompt only (Q1 a).
- One button per compared run whose prompt differs from the current one, so rollback is allowed.
  Only `succeeded` or `partial` runs qualify. An equal prompt gives a disabled "Current config" and
  409 `already_current` (Q2 b).
- A server endpoint, `POST /eval-runs/:id/promote` (Q3 a).
- A confirm dialog; promote is allowed while an eval runs, with a note (Q4 a + x).
- Only the DB changes; the UI shows a note and offers Copy prompt (Q5 a).
- The modal closes and a toast with "Run eval" appears. "Restored from vK" appears only in the toast
  and the response, with no schema change (Q6 a + i).
- P1, P2, P3 and P5 are accepted. P6 is rejected. P4 (provider key and model warning) is dropped
  because promote no longer changes the provider or model.

Defaults chosen by the spec writer (the user may override them):
- The disabled label stays "Current config", as answered, although only the prompt is compared.
- When both runs have the same prompt, only the newer run's button is shown (AC-04).
- The confirm dialog lists provider, model and strategy differences between the run and the current
  agent as information only (AC-07).
- Optimistic concurrency through `expected_agent_version` and 409 `agent_changed` (AC-13, P3).
- The toast's "Run eval" uses trials 1 (AC-23).
- The rate limit is 5 per minute, matching the run-start routes (AC-19).
- 422 `run_not_promotable` for runs that are running, cancelled or failed (AC-14).

## Suggested edits outside scope
- `docs/agent-prompts/README.md`: after a promote, sync the matching `docs/agent-prompts/*.md` file
  with the promoted prompt (Copy prompt in the toast), because the DB is the runtime truth.
- `server/INSIGHTS.md`: after implementation, note that skill-link changes (`setSkills`) do not bump
  the agent version or write `agent_versions`. This matters for any future "restore full config"
  feature.
