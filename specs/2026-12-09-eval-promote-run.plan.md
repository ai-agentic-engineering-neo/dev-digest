# Implementation Plan: Promote a run's system prompt from the Compare modal

## Requirements source
- Spec: `specs/2026-12-09-eval-promote-run.md` (SPEC-2026-12-09-eval-promote-run, Status: approved 2026-12-09). Parent spec `specs/2026-12-09-eval-pipeline.md` stays in force; design D4 in `specs/2026-12-09-eval-pipeline.design.md` ("Buttons: "Close", "Promote v7"").
- Review answers (user): Q1 (a), Q2 (a) with 10 s when actions are present, Q3 (a), Q4 "agent_changed wins over already_current", R1–R4 accepted, mode multi.

## Requirements
REQ-01..REQ-30 = spec AC-01..AC-30, one to one (wording elided with "…"; the spec text is binding). REQ-31..REQ-37 come from the review answers. REQ-38..REQ-42 are the spec's non-functional requirements.

| REQ | Quoted statement | Origin | Check |
|---|---|---|---|
| REQ-01 | "КОЛИ the Compare modal has loaded both runs and the agent, … show, next to "Close", one "Promote v{agent_version}" button for each of the two runs." | AC-01 | `promoteButtons` unit; CompareModal test |
| REQ-02 | "ЯКЩО a compared run's frozen system prompt is identical to the agent's current system prompt, … disabled with the label "Current config"." | AC-02 | helper unit; CompareModal test |
| REQ-03 | "ЯКЩО a compared run's status is not `succeeded` or `partial`, … not show a Promote button for that run." | AC-03 | helper unit |
| REQ-04 | "ЯКЩО both compared runs have identical frozen system prompts, … one Promote button only, for the newer run, labelled with its agent version." | AC-04 | helper unit |
| REQ-05 | "ПОКИ the agent or either run is loading, or the agent request failed, … no enabled Promote button." | AC-05 | helper unit; CompareModal test |
| REQ-06 | "КОЛИ the user clicks an enabled "Promote vX" button, … confirm dialog that shows: the agent name, its current version and the run's agent version; a line diff from the agent's current system prompt to the run's frozen system prompt; the note "Only the system prompt is changed. …"; the buttons "Cancel" and "Promote"." | AC-06 | PromoteConfirm test |
| REQ-07 | "ЯКЩО the agent's current provider, model or strategy differs from the promoted run's frozen values, … list each differing field as "run: <value> / current: <value>" and state that the eval results of vX were measured with the run's values." | AC-07 | `runConfigDiffs` unit; PromoteConfirm test |
| REQ-08 | "ПОКИ an eval run of the agent has status `running`, … show the note "An eval run is in progress; it keeps using the previous version." and still allow Promote." | AC-08 | PromoteConfirm test |
| REQ-09 | "КОЛИ the user clicks "Cancel" … close the dialog and change nothing." | AC-09 | PromoteConfirm/CompareModal test (no POST) |
| REQ-10 | "КОЛИ the server receives `POST /eval-runs/:id/promote` with `{ expected_agent_version }` … set the agent's system prompt to the run's frozen system prompt; leave every other agent field and the skill links unchanged; increase the agent version by exactly 1 and record the new config in `agent_versions` …; respond 200 with `agent_id`, `agent_version_before`, `agent_version_after` and `restored_from_version`" | AC-10 | eval-promote.it |
| REQ-11 | "… take the promoted prompt only from the run's stored snapshot. The request body (shall) accept no prompt text or other config field." | AC-11 | contracts.test (strict); eval-routes.test (422 on `system_prompt`) |
| REQ-12 | "ЯКЩО the run's frozen system prompt equals the agent's current system prompt, … 409 `already_current` and create no new agent version." | AC-12 | eval-promote.it |
| REQ-13 | "ЯКЩО `expected_agent_version` differs from the agent's current version, … 409 `agent_changed` with the current version and change nothing." | AC-13 | eval-promote.it |
| REQ-14 | "ЯКЩО the run's status is `running`, `cancelled` or `failed`, … 422 `run_not_promotable` and change nothing." | AC-14 | eval-service.test; eval-promote.it |
| REQ-15 | "ЯКЩО the run does not exist, belongs to another workspace, or its agent no longer exists, … 404." | AC-15 | eval-service.test; eval-promote.it |
| REQ-16 | "ЯКЩО the path id is not a uuid or the body does not match the contract (missing, non-integer or non-positive `expected_agent_version`, or unknown fields), … 422 before any handler logic." | AC-16 | eval-routes.test (`app.inject`, service spy not called) |
| REQ-17 | "ПОКИ an eval run of the agent has status `running`, … still accept the promote. The running run's snapshot, results and recorded agent version (shall) stay unchanged." | AC-17 | eval-promote.it |
| REQ-18 | "… apply the version check, the prompt update and the version record atomically. Of two concurrent promotes carrying the same `expected_agent_version`, at most one (shall) succeed and the other (shall) get 409 `agent_changed`." | AC-18 | eval-promote.it (`Promise.all`) |
| REQ-19 | "… rate-limit `POST /eval-runs/:id/promote` to at most 5 requests per minute." | AC-19 | eval-ratelimit.it (6th → 429) |
| REQ-20 | "КОЛИ a promote succeeds, … not write, create or change any file under `docs/agent-prompts/`." | AC-20 | code review: no fs/adapter call on the path |
| REQ-21 | "ПОКИ the promote request is in flight, … disable both Promote buttons and the dialog's "Promote" button and show a busy indicator." | AC-21 | CompareModal test (pending fetch) |
| REQ-22 | "КОЛИ a promote succeeds, … close the confirm dialog and the Compare modal; show a toast "<agent name> is now v{agent_version_after} (restored from v{restored_from_version})" with the actions "Run eval" and "Copy prompt", and the note "docs/agent-prompts is not updated automatically"; refresh the agent, its versions, its eval runs and the Eval Dashboard data …" | AC-22 | AgentEvalDetail test; hook test |
| REQ-23 | "КОЛИ the user clicks "Run eval" in the success toast, … start an eval run for that agent with trials 1, under the same rules and errors as the parent spec's run start …, and show any such error as a toast." | AC-23 | AgentEvalDetail test |
| REQ-24 | "КОЛИ the user clicks "Copy prompt" … copy the promoted system prompt as plain text to the clipboard. ЯКЩО the clipboard is unavailable, … say that copying failed." | AC-24 | AgentEvalDetail test (stubbed / missing `navigator.clipboard`) |
| REQ-25 | "ЯКЩО the server responds 409 `agent_changed`, … keep the modal open, show "The agent was changed since you opened this comparison", refetch the agent and recompute the button states." | AC-25 | CompareModal test |
| REQ-26 | "ЯКЩО the server responds 409 `already_current`, … show that run's button as "Current config" after refetching the agent." | AC-26 | CompareModal test |
| REQ-27 | "ЯКЩО the promote request fails with a network error, a 5xx, 404 or 422, … keep the modal open, show the error message, and leave the agent data as last loaded." | AC-27 | CompareModal test |
| REQ-28 | "… render the prompt diff and the copied prompt as plain text, never as HTML or executed markdown." | AC-28 | PromoteConfirm test with `<script>`/`**x**` prompt; grep: no `dangerouslySetInnerHTML` |
| REQ-29 | "ЯКЩО a prompt line … is longer than the dialog width, … wrap it. ЯКЩО the diff is taller than the dialog, … scroll it inside a fixed-height area." | AC-29 | PromoteConfirm test asserts `white-space: pre-wrap` and fixed `max-height` + `overflow: auto` |
| REQ-30 | "… define the promote request and response shapes in the eval contract, identical in `server/src/vendor/shared` and `client/src/vendor/shared`, checked by the existing parity test." | AC-30 | `server/test/eval-contracts-parity.test.ts`; checks.sh contracts-sync |
| REQ-31 | "extend ToastProvider/notify backward-compatibly with optional detail, actions and durationMs; 10 s when actions are present" | Q2 | `client/src/lib/toast.test.tsx`; existing `notify.x(msg)` callers compile unchanged |
| REQ-32 | "new atomic AgentsRepository method (updateSystemPromptIfVersion, one transaction, discriminated result), called via container.agentsRepo; eval/service.ts switches its type import to Container['agentsRepo']" | Q1 | agents-versions.it; `boundaries` check passes on `eval/service.ts` |
| REQ-33 | "pass `running` from the parent" (in-progress note source for REQ-08) | Q3 | AgentEvalDetail/CompareModal test |
| REQ-34 | "agent_changed wins over already_current" | Q4 | eval-promote.it (stale version + equal prompt → `agent_changed`) |
| REQ-35 | The modal reads the agent with `useAgent(agentId)` and refetches it when opened | R1 | CompareModal test (GET `/agents/:id` on open) |
| REQ-36 | On success invalidate `["agents"]`, `["agent", id]`, `["agent-versions", id]` (no such query exists today) and `evalKeys.all` | R2 | hook test |
| REQ-37 | Button-state and config-diff logic in pure helpers with unit tests; dialog as child `CompareModal/_components/PromoteConfirm/`; parent passes `onPromoted` | R3 | helpers.test.ts; file layout |
| REQ-38 | "No migration and no schema change." | spec NFR | `git status server/src/db` clean |
| REQ-39 | "Promote makes no LLM, GitHub or other network call." | spec NFR | eval-service.test: no LLM factory call; code review |
| REQ-40 | "Server tests are hermetic with mocks, except tests of the atomic version check (AC-18), which are `*.it.test.ts`." | spec NFR | file names |
| REQ-41 | "Client tests: vitest + jsdom with `fetch` mocked, covering the button states (AC-01 to AC-05), the confirm dialog, success and the 409 paths." | spec NFR | client tests in steps 7–10 |
| REQ-42 | "UI strings go in `client/messages/en/eval.json`." | spec NFR | no literals in JSX; eval.json diff |

R4 (INSIGHTS note on `setSkills`) is a main-session task at the end (step 11), not a requirement checked against code.

## Non-goals
- NON-01: restoring provider, model, strategy, skill links, skill bodies, `output_schema`, `ci_fail_on`, `repo_intel`, name, description or enabled.
- NON-02: storing "restored from vK" in the DB (no schema change, no migration).
- NON-03: writing or syncing `docs/agent-prompts/*.md`.
- NON-04: Promote from Recent runs, the Eval Dashboard or the AgentEditor.
- NON-05: Promote from another agent's runs or across workspaces.
- NON-06: an MCP tool.
- NON-07: undoing a promote.

## Execution mode
multi

## Context used
- Root `CLAUDE.md`: zod contracts are route schemas and client types (422 before the handler); `vendor/shared` drift; DB is runtime truth for prompts; DB tests `*.it.test.ts`.
- `server/CLAUDE.md`: routes declare zod params/body; tighter rate limits on expensive routes.
- `client/CLAUDE.md`: data only via `src/lib/hooks/*`; strings in `messages/`; colocated `_components/` with tests.
- server INSIGHTS:
  - 2026-11-30: `boundaries` fails on old violations in edited files. `eval/service.ts` has one (`import type { AgentsRepository } from '../agents/repository.js'`), which REQ-32 removes.
  - 2026-12-03: rate-limit tests need `NODE_ENV=development` in an `.it` test.
  - 2026-11-30: a 429 carries code `internal_error`, so key on status.
  - 2026-12-09: eval `.it` tests build the app with `secrets: { get: async () => undefined }`.
  - 2026-12-09: inside a transaction, use `onConflictDoNothing().returning()`, not a caught 23505.
  - 2026-12-09: contracts-sync compares hunks. `contracts/eval.ts` is byte-identical today (parity test), so append-only identical hunks are safe.
- client INSIGHTS:
  - `user-event` is not installed, so use `fireEvent`.
  - `Skeleton` takes no `aria-label`.
  - A query-level `retry` overrides the test client.
  - Bracketed paths do not work as a vitest filter (`vitest run CompareModal`).
- Code facts (code wins over docs):
  - `AgentsRepository.update` is select → update → `snapshotVersion` with no transaction or version guard, so it cannot satisfy REQ-18.
  - `client/src/lib/toast.tsx` has message-only toasts that close after 4 s.
  - `providers.tsx` already raises a global error toast for every failed mutation.
  - `orderForCompare` returns `[older, newer]` by `started_at`, so CompareModal `a` is older and `b` is newer.
  - `getRunRecord` inner-joins `agents`, so a deleted agent gives `undefined`.
  - `EvalRunDetail` already carries `status`, `agent_version`, `provider`, `model`, `strategy` and `system_prompt`.
  - The `Agent` DTO has `version`, `system_prompt`, `provider`, `model`, `strategy` and `name`.

## Affected modules
| Package | Path | New / modify | Reuse |
|---|---|---|---|
| shared | `server/src/vendor/shared/contracts/eval.ts`, `client/src/vendor/shared/contracts/eval.ts` | modify (identical append) | existing `index.ts` re-export of `contracts/eval.ts` |
| server | `server/src/modules/agents/repository.ts` | modify: new `updateSystemPromptIfVersion`; `snapshotVersion`/`linkedSkills`/`skillIdsForAgent` take optional executor | `snapshotVersion` (same `config_json` shape as PUT) |
| server | `server/src/modules/eval/repository.ts` | modify: `getRunForPromote` | `runCols`/`toRun`, workspace scoping as `getRunRecord` |
| server | `server/src/modules/eval/service.ts` | modify: `promote`; type import → `Container['agentsRepo']` | `AppError`, `NotFoundError` |
| server | `server/src/modules/eval/routes.ts` | modify: new route | `IdParams`, `getContext`, rate-limit config pattern |
| server | `server/test/eval-service.test.ts`, `eval-routes.test.ts`, `eval-ratelimit.it.test.ts`, `agents-versions.it.test.ts`, new `eval-promote.it.test.ts`, `contracts.test.ts` | modify/new | `eval-fixtures.ts`, `test/helpers/pg.ts` |
| client | `client/src/lib/toast.tsx`, new `client/src/lib/toast.test.tsx` | modify/new | existing `notify` bridge |
| client | `client/src/lib/hooks/eval.ts` (+ `eval.test.ts` if present, else new) | modify: `usePromoteEvalRun` | `evalKeys`, `api.post`, `ApiError` |
| client | `client/src/app/eval/agents/[id]/_components/AgentEvalDetail/**` | modify CompareModal, helpers, AgentEvalDetail; new `_components/CompareModal/_components/PromoteConfirm/` | `lineDiff`, `useAgent`, `useStartEvalRun`, `Modal`/`Button` from `@devdigest/ui` |
| client | `client/messages/en/eval.json` | modify (`compare.promote.*`) | — |

reviewer-core, mcp, e2e: untouched.

## Contracts
Appended identically to both `contracts/eval.ts` copies (after `EvalCompare`):
- `EvalPromoteBody = z.object({ expected_agent_version: z.number().int().positive() }).strict()`; `export type EvalPromoteBody`.
- `EvalPromoteResult = z.object({ agent_id: z.string().uuid(), agent_version_before: z.number().int(), agent_version_after: z.number().int(), restored_from_version: z.number().int() })`; `export type EvalPromoteResult`.

API:
| Method | Path | Body | 200 response | Errors |
|---|---|---|---|---|
| POST | `/eval-runs/:id/promote` | `EvalPromoteBody` | `EvalPromoteResult` | 422 validation (non-uuid id, bad/unknown body); 404 `not_found` (run, workspace, agent); 422 `run_not_promotable`; 409 `agent_changed` (`details.current_version`); 409 `already_current`; 429 (rate limit, code `internal_error`) |

Error codes are `AppError` codes as in the parent plan (no zod enum). DB: no change.

## Skills for implementation
| Skill | Rules that apply | Steps |
|---|---|---|
| zod | object schemas `.strict()` to reject unknown keys; `.int().positive()` at definition; infer types with `z.infer`, no hand-written duplicates | 1 |
| onion-architecture | rule 2: route = schema + one service call; rule 3: service imports no drizzle/fastify, maps results to `AppError`; rule 5: only the repository knows tables, returns a discriminated union (no rows upward); rule 8: domain errors mapped in `app.ts`; rule 10: other modules via container (`container.agentsRepo`), not file imports; rule 11: service tested with fakes, repository with `.it`; "do not copy known violations" (REQ-32 removes one) | 2, 3, 4, 5 |
| drizzle-orm-patterns | `db.transaction(async tx => …)` for multi-step writes; pass `tx` to every query inside; `.for('update')` row lock; `.returning()` for the updated row | 2 |
| fastify-best-practices | per-route `config.rateLimit`; schema-validated `params`/`body`; test with `app.inject` | 4, 5 |
| unit-testing | pinned clock where time is read; cleanup (`vi.restoreAllMocks`, `vi.unstubAllGlobals`, `cleanup()`); fake only I/O (`fetch`, `navigator.clipboard`, repositories via fakes); a behaviour comment directly above every `expect` | 5, 6, 7, 8, 9, 10 |
| frontend-ui-architecture | colocate: PromoteConfirm under `CompareModal/_components/`; pure logic in `CompareModal/helpers.ts`; data only through `lib/hooks/eval.ts`; strings in `messages/en/eval.json`; imports via folder `index.ts` and `@/`; toast change stays in `src/lib/toast.tsx` (cross-feature) | 6–10 |
| react-best-practices | derive button states during render (no `useState`+`useEffect` sync); state at lowest owner (`confirmFor` run id in CompareModal); keep components pure, handlers bind only | 8, 9, 10 |
| next-best-practices | files stay `"use client"`; no new route | 9, 10 |
| react-testing-library | test user flows (open → confirm → toast) by role/text; `fireEvent` (no user-event); mock only `fetch` | 6, 9, 10 |

## Steps

1. **Promote contracts.**
   - REQ-11, REQ-16 (schema part), REQ-30.
   - Files: both `contracts/eval.ts` copies, an identical append (see Contracts). Diff the two copies first; they must stay byte-identical.
   - Tests: `server/test/contracts.test.ts` cases:
     - `EvalPromoteBody` accepts `{expected_agent_version: 3}`;
     - it rejects missing, `0`, `-1`, `1.5`, `"3"` and `{expected_agent_version: 3, system_prompt: "x"}`;
     - `EvalPromoteResult` parses a fixture.
   - Skills: zod. Depends on: none. Track: contract.

2. **Atomic agents write.**
   - REQ-10, REQ-12, REQ-13, REQ-18, REQ-32, REQ-34.
   - File: `server/src/modules/agents/repository.ts`.
     - Give `linkedSkills`, `skillIdsForAgent` and the private `snapshotVersion` an optional `exec: Db | Tx = this.db` parameter. Existing callers stay unchanged.
     - Add `updateSystemPromptIfVersion(workspaceId: string, agentId: string, expectedVersion: number, systemPrompt: string): Promise<PromptUpdateResult>`.
     - `PromptUpdateResult` is an exported union: `{kind:'updated'; before:number; after:number} | {kind:'agent_changed'; currentVersion:number} | {kind:'already_current'} | {kind:'not_found'}`.
   - Logic, all in one `this.db.transaction`:
     1. `SELECT … FOR UPDATE`, workspace-scoped. No row → `not_found`.
     2. `version !== expectedVersion` → `agent_changed` (checked before equality, REQ-34).
     3. `systemPrompt === row.systemPrompt` → `already_current`.
     4. `UPDATE agents SET system_prompt, version = expected+1 WHERE id AND workspace AND version = expected RETURNING`.
     5. `snapshotVersion(updated, expected+1, tx)` → `updated`.
   - No other field is in the `SET`. The row lock serialises racers; the loser sees the new version and gets `agent_changed`.
   - Do not change `update()`.
   - Skills: onion-architecture, drizzle-orm-patterns.
   - Tests: extend `server/test/agents-versions.it.test.ts`:
     - the update keeps every other column and the skill links, and writes `agent_versions` v+1 with the new prompt;
     - `agent_changed`, `already_current` and `not_found` paths each leave the row and versions unchanged.
   - Depends on: none (no contract use). Track: server.

3. **Eval service `promote`.**
   - REQ-10, REQ-11, REQ-14, REQ-15, REQ-17, REQ-20, REQ-32, REQ-39.
   - Files:
     - `server/src/modules/eval/repository.ts`: `getRunForPromote(workspaceId, runId) → {agentId, status, agentVersion, systemPrompt} | undefined`. It is workspace-scoped, inner-joins `agents`, and reads `snapshot->'system_prompt'` (use `.mapWith` per INSIGHTS if selected via raw `sql`). Types go in `types.ts` if needed.
     - `server/src/modules/eval/service.ts`:
       - Replace `import type { AgentsRepository } from '../agents/repository.js'` with `import type { Container } from '../../platform/container.js'`, and type the constructor param and `AgentRow` from `Container['agentsRepo']`, as `reviews/service.ts` does.
       - Add `promote(workspaceId, runId, expectedVersion): Promise<EvalPromoteResult>`:
         - run missing → `NotFoundError('Eval run not found')`;
         - status not `succeeded|partial` → `AppError('run_not_promotable', …, 422)`;
         - call `agentsRepo.updateSystemPromptIfVersion(ws, run.agentId, expectedVersion, run.systemPrompt)`;
         - map `not_found` → `NotFoundError('Agent not found')`, `agent_changed` → `AppError('agent_changed', …, 409, { current_version })`, `already_current` → `AppError('already_current', …, 409)`;
         - `updated` → `{agent_id, agent_version_before, agent_version_after, restored_from_version: run.agentVersion}`.
       - No executor, LLM or fs call.
   - Skills: onion-architecture.
   - Tests: `server/test/eval-service.test.ts` with fake repos:
     - status matrix `running|cancelled|failed` → 422 and the agents fake is not called;
     - missing run → 404;
     - each union kind maps to the right error or result;
     - the prompt passed to the agents fake is the snapshot's.
   - Fix the fakes in `eval-snapshot.test.ts` only if typing requires it.
   - Depends on: 1, 2. Track: server.

4. **Route.**
   - REQ-10, REQ-16, REQ-19.
   - File: `server/src/modules/eval/routes.ts`. Add `app.post('/eval-runs/:id/promote', { schema: { params: IdParams, body: EvalPromoteBody }, config: PROMOTE_LIMIT }, …)` → `service.promote(await ws(req), req.params.id, req.body.expected_agent_version)`, returning 200.
   - `PROMOTE_LIMIT = { rateLimit: { max: 5, timeWindow: '1 minute' } }`, next to `RUN_START_LIMIT`.
   - Update the route list comment.
   - Skills: fastify-best-practices, onion-architecture.
   - Tests: `server/test/eval-routes.test.ts` (`app.inject`): non-uuid id, empty body, `0`, `1.5` and an extra `system_prompt` each → 422, with the service not reached.
   - Depends on: 3. Track: server.

5. **Server integration tests.**
   - REQ-10, REQ-12, REQ-13, REQ-15, REQ-17, REQ-18, REQ-19, REQ-34, REQ-40.
   - Files:
     - New `server/test/eval-promote.it.test.ts`. Use the `buildApp` setup of `eval.it.test.ts`, with the `secrets` override and empty keys. Seed agent v1 and a `succeeded` run frozen with prompt P1, then PUT the agent to P2 (v2). Cases:
       - promote → 200 `{before:2, after:3, restored_from_version:1}`; the agent prompt is P1; provider/model/strategy/skills are unchanged; `GET /agents/:id/versions` has v3 with P1;
       - repeat with `expected 3` → 409 `already_current`, still v3;
       - stale `expected 2` with an equal prompt → 409 `agent_changed`, `details.current_version` 3 (REQ-34);
       - another workspace's run, an unknown uuid, and a run whose agent was deleted → 404;
       - `cancelled`/`failed` run → 422 `run_not_promotable`;
       - a `running` run of the agent (inserted after `buildApp`, INSIGHTS boot reaper) keeps its snapshot, results and `agent_version` after promoting another run;
       - `Promise.all` of two promotes with the same expected version → exactly one 200 and one 409 `agent_changed`, and exactly one new `agent_versions` row.
     - `server/test/eval-ratelimit.it.test.ts`: 6 POSTs to promote within a minute with `NODE_ENV=development` → the 6th has status 429 (key on status).
   - Depends on: 4. Track: server.

6. **Toast with actions.**
   - REQ-22 (toast part), REQ-31.
   - File: `client/src/lib/toast.tsx`.
     - Add `ToastOptions = { detail?: string; actions?: { label: string; onClick: () => void }[]; durationMs?: number }`.
     - `toast`/`success`/`error`/`info` and `notify.*` take an optional `opts` as the last argument. The pusher signature becomes `(message, kind?, opts?)`.
     - Default duration is 4000 ms; it is 10000 ms when `actions?.length`; an explicit `durationMs` wins.
     - Render `detail` as a muted line and the actions as buttons. Clicking an action runs `onClick` and dismisses that toast.
     - Text renders as React text only.
   - New `client/src/lib/toast.test.tsx`:
     - `notify.success("x")` still shows and auto-dismisses at 4 s;
     - with actions it stays until 10 s, shows the detail, and an action click calls the handler and dismisses;
     - the explicit `durationMs` is honoured;
     - pin fake timers per unit-testing rule 1.
   - Skills: frontend-ui-architecture, react-best-practices, react-testing-library, unit-testing.
   - Depends on: none. Track: client.

7. **Promote hook.**
   - REQ-22 (refresh), REQ-36.
   - File: `client/src/lib/hooks/eval.ts`. Add `usePromoteEvalRun(agentId: string)`:
     - mutation `({ runId, expected_agent_version }) => api.post<EvalPromoteResult>(`/eval-runs/${runId}/promote`, { expected_agent_version })`;
     - `onSuccess` invalidates `["agents"]`, `["agent", agentId]`, `["agent-versions", agentId]` and `evalKeys.all`.
   - Import types from `@devdigest/shared`. Re-export from `client/src/lib/hooks/index.ts` only if that file re-exports the eval hooks today.
   - Tests: in the hooks test file next to it (create `client/src/lib/hooks/eval.test.ts` if absent): POST body and path; the invalidated keys.
   - Skills: frontend-ui-architecture, unit-testing.
   - Depends on: 1. Track: client.

8. **Pure helpers.**
   - REQ-01–REQ-05, REQ-07, REQ-37.
   - File: `CompareModal/helpers.ts` (+ `helpers.test.ts`):
     - `promoteButtons(input: { older?: EvalRunDetail; newer?: EvalRunDetail; agent?: Agent; agentLoading: boolean; agentError: boolean; pending: boolean }) → { runId: string; version: number; state: 'enabled' | 'current' | 'disabled' }[]`. Rules:
       - only `succeeded|partial` runs get a button;
       - both prompts equal → only `newer`;
       - prompt === `agent.system_prompt` → `current`;
       - anything loading or errored → no `enabled`;
       - `pending` → every button `disabled`;
       - order: older, newer.
     - `runConfigDiffs(run: EvalRunDetail, agent: Agent) → { key: 'provider' | 'model' | 'strategy'; run: string; current: string }[]`.
   - Tests: one case per rule above.
   - Skills: frontend-ui-architecture, unit-testing.
   - Depends on: 1. Track: client.

9. **PromoteConfirm dialog.**
   - REQ-06–REQ-09, REQ-21, REQ-28, REQ-29, REQ-42.
   - Design: no mockup beyond D4 buttons (`specs/2026-12-09-eval-pipeline.design.md` D4); the dialog layout is free within the spec.
   - New `CompareModal/_components/PromoteConfirm/{PromoteConfirm.tsx,index.ts,PromoteConfirm.test.tsx}`:
     - a `Modal` from `@devdigest/ui`;
     - props: `agent`, `run`, `running: boolean`, `pending: boolean`, `error: string | null`, `onConfirm`, `onCancel`;
     - shows the agent name, `v{agent.version}` → `v{run.agent_version}`;
     - renders `lineDiff(agent.system_prompt, run.system_prompt)` exactly like CompareModal's `<pre>` (text children, `whiteSpace: "pre-wrap"`, fixed `maxHeight` + `overflow: auto`);
     - shows the fixed note, then the `runConfigDiffs` rows as "run: … / current: …" plus the measured-with note, then the in-progress note when `running`;
     - `Cancel` → `onCancel`; `Promote` → `onConfirm`, disabled with a busy label/`aria-busy` while `pending`;
     - shows `error` inline (`role="alert"`).
   - All strings go in `client/messages/en/eval.json` under `compare.promote.*`, with the spec texts verbatim.
   - Tests:
     - content incl. the HTML/markdown prompt rendered literally (no `<script>` element, `**x**` visible);
     - config-diff rows; the running note;
     - Cancel issues no request; pending disables Promote.
   - Skills: frontend-ui-architecture, react-best-practices, react-testing-library, unit-testing.
   - Depends on: 8. Track: client.

10. **Wire CompareModal and AgentEvalDetail.**
    - REQ-01, REQ-05, REQ-21–REQ-27, REQ-33, REQ-35, REQ-41.
    - Files:
      - `CompareModal.tsx`:
        - new props `agentId`, `running: boolean`, `onPromoted(result: EvalPromoteResult, prompt: string)`;
        - `useAgent(agentId)` with a `refetch()` on mount (REQ-35);
        - footer: "Close" plus `promoteButtons(...)` rendered as `Button`s labelled `Promote v{n}` or "Current config" (disabled);
        - local state `confirmRunId`, `error`;
        - confirm → `usePromoteEvalRun(agentId).mutate({ runId, expected_agent_version: agent.version })`;
        - `onSuccess` → `onPromoted(result, run.system_prompt)` (the parent closes the modal);
        - `ApiError` 409 `agent_changed` → close the dialog, show the `agentChanged` message, `agent.refetch()`;
        - 409 `already_current` → close the dialog, `agent.refetch()` (the button becomes "Current config");
        - other errors → keep the dialog open with `error.message`, no refetch.
      - `AgentEvalDetail.tsx`:
        - pass `agentId`, `running={!!running}` (Q3) and `onPromoted`;
        - `onPromoted` → `setComparing(false)`, `setSelected([])`, then `notify.success(t('compare.promote.toast', { name, after, from }), { detail: t('compare.promote.docsNote'), actions: [ … ] })`;
        - action "Run eval" → `start.mutate({ trials: 1 })`. Errors already toast via the global mutation `onError` in `providers.tsx`; do not add a second `notify.error`;
        - action "Copy prompt" → `navigator.clipboard?.writeText(prompt)` → `notify.info(copied)`, or on missing API or rejection → `notify.error(copyFailed)`.
    - Tests:
      - `CompareModal.test.tsx` (fetch mocked):
        - button states for loading, agent error, equal prompt, both equal and current;
        - open confirm → Promote → buttons disabled while pending → `onPromoted` called with the result and prompt;
        - 409 `agent_changed` → message plus a second GET `/agents/:id`;
        - 409 `already_current` → "Current config";
        - 500 and network error → modal open with the message.
      - `AgentEvalDetail.test.tsx`: success shows the toast text and detail; "Run eval" POSTs `/agents/:id/eval-runs` `{trials:1}`; "Copy prompt" writes the plain prompt (stub `navigator.clipboard`), and the missing clipboard shows the failure text.
    - Skills: frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, unit-testing.
    - Depends on: 6, 7, 9. Track: client.

11. **Main session, at the end (no track).**
    - Append to `server/INSIGHTS.md` (R4): skill-link changes (`setSkills`) do not bump `agents.version` or write `agent_versions`, which matters for a future full-config restore.
    - Add any other new non-duplicate insights to `server/INSIGHTS.md` / `client/INSIGHTS.md`.
    - Add the plan link next to the spec in `specs/README.md` if that index lists plans.
    - Depends on: all.

## Parallel tracks
| Track | Steps | Boundaries (globs it may change) | Wave | Depends on |
|---|---|---|---|---|
| contract | 1 | `server/src/vendor/shared/contracts/eval.ts`, `client/src/vendor/shared/contracts/eval.ts`, `server/test/contracts.test.ts` | 0 | — |
| server | 2–5 | `server/src/modules/agents/repository.ts`, `server/src/modules/eval/{service,routes,repository,types}.ts`, `server/test/eval-service.test.ts`, `server/test/eval-routes.test.ts`, `server/test/eval-snapshot.test.ts`, `server/test/eval-fixtures.ts`, `server/test/eval-promote.it.test.ts`, `server/test/eval-ratelimit.it.test.ts`, `server/test/agents-versions.it.test.ts` | 1 | contract |
| client | 6–10 | `client/src/lib/toast.tsx`, `client/src/lib/toast.test.tsx`, `client/src/lib/hooks/eval.ts`, `client/src/lib/hooks/eval.test.ts`, `client/src/lib/hooks/index.ts`, `client/src/app/eval/agents/[id]/_components/AgentEvalDetail/**`, `client/messages/en/eval.json` | 1 | contract |

- There is no `Track: main` step because no dependency is installed.
- Server and client meet only through `EvalPromoteBody`/`EvalPromoteResult` and the API table in Contracts.
- core, mcp and e2e are untouched.
- Outside the tracks: step 11 (`server/INSIGHTS.md`, `client/INSIGHTS.md`, `specs/README.md`).

## Agent handoffs
Run `/sdd-run plan=specs/2026-12-09-eval-promote-run.plan.md` in a new chat.

## Verification
- `sh .claude/scripts/checks.sh --changed` (repo root). It covers server/client typecheck, unit and `.it` tests, `contracts-sync` and `boundaries`.
- `cd client && pnpm dev`, plus the server running. Open `/eval/agents/<id>`, compare two finished runs, promote the older one, then check:
  - the toast and its actions;
  - the new version in the AgentEditor;
  - no file changed under `docs/agent-prompts/` (`git status docs/agent-prompts`, REQ-20).
- `git status server/src/db` shows no new migration or schema change (REQ-38).

## Risks & constraints
- **Boundaries:** `eval/service.ts` fails `boundaries` once edited unless the `AgentsRepository` import is replaced (REQ-32). Check that `agents/repository.ts` passes after the edit; if it carries an old violation, keep the edit minimal and report it rather than refactor.
- **Contract drift:** `contracts/eval.ts` must stay byte-identical (parity test). Append only, with the same hunk in both copies.
- **Transaction typing:** making `snapshotVersion`/`linkedSkills` accept `tx` must not change existing callers (`insert`, `update`, `EvalService.createRun`). Keep the default `this.db`.
- **Lock vs CAS:** the `FOR UPDATE` lock and the `WHERE version = expected` guard are both kept. If the guarded UPDATE returns `[]`, re-read the version and return `agent_changed`.
- **Double error toasts:** `providers.tsx` toasts every mutation error globally, so promote errors show both inline (REQ-27) and as a toast. Do not add another `notify.error` for promote or the toast's "Run eval".
- **Real keys:** `.it` tests use the `secrets` override and empty keys (INSIGHTS).
- **`agent-versions` key:** no client query uses it today, so its invalidation is a no-op kept for later (R2).

## Open questions
None.
