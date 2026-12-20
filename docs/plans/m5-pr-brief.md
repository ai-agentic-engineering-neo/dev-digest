# Development Plan: PR Brief — PR Why + Risk Brief (M5)

- Specs: SPEC-03 — [server](../../server/specs/M5-pr-brief.md) (AC-1…AC-41), [client](../../client/specs/M5-pr-brief.md) (AC-1…AC-30, tagged P1/P2/P3)
- Packages: server, client, e2e (contracts in both `@devdigest/shared` copies)
- Execution mode: multi-agent — chosen by the user on 2026-12-06
- Cross-model review: [m5-pr-brief.cross-model-review.md](m5-pr-brief.cross-model-review.md) (GPT-5.6 Sol, 2026-12-06; findings F1–F14, SI-1, SI-2)
- Status: implemented — 2026-12-06 (approved 2026-12-06; updated after the cross-model review, same day). Verification: [m5-pr-brief.verification.md](m5-pr-brief.verification.md) — VERIFIED, 71 of 71 ACs. The user approved the plan before
  the review. The review's changes add tests and one input-cap AC (server AC-41), and remove the option to skip P3.
  Synced the same day with the final amendment round of the server spec (AC-19, AC-20, AC-22, AC-40, AC-41 and the
  cost line), with no renumbering.

AC IDs always carry their package: `server AC-n` / `client AC-n` (both specs start at AC-1).

**Spec amendments in force** (all present in `server/specs/M5-pr-brief.md`, re-read 2026-12-06 before finalising):
- server AC-17: CRITICAL > WARNING > SUGGESTION.
- server AC-8 / AC-22: `missing` / `trimmed` are fixed string lists; `trimmed` now includes `blast_symbols`.
- server AC-18 / AC-26: direct attachments of enabled agents only, unreadable documents skipped.
- server AC-20: the `blast_callers` cut also removes the endpoints and crons reached through those callers.
- server AC-40: the last budget cuts — ranges capped at 20 per file, then files dropped below 100, then changed symbols capped at 50 (then fewer, down to none) as `blast_symbols`.
- **server AC-41** (cross-model SI-1, extended):
  - fixed character caps on the core inputs, plus a `cl100k_base` token cap per core value;
  - totals line and enum values ≤ 100 tokens; instructions ≤ 2,000 tokens;
  - so the capped core is ≤ 7,000 tokens and the prompt always fits.
- server AC-19 and the cost line: ≤ 8,000 tokens for every input.
- server AC-21: the budget cuts never touch title, intent or instructions; those are capped once, by AC-41.
- server AC-29 (SI-2): exact `file_refs` grammar.

## Goal and definition of done

A reviewer opens a PR's Overview and sees a PR Brief block. With no brief, it offers "Generate brief". Generating makes
exactly one structured model call on the `risk_brief` feature model, over facts that were already computed (files and
hunk ranges, smart-diff roles, intent, blast radius, findings, up to 3 attached specs). Those facts are capped on input.
The input is never over 8,000 tokens, for any input in any language, and never contains a hunk body. Every risk and
focus item in the output is checked against the PR's real files and hunks before it is stored. Reloading shows the
stored brief with no model call, and a new head SHA marks it out of date. Focus items and risks open Files changed on
the cited file and line through the URL.

- [ ] Every AC of both specs (41 server + 30 client = 71) has a step, a test named with its AC-ID, and passes (see Traceability)
- [ ] The mentor's minimum test set exists and passes (listed under "Tests", first block)
- [ ] One generation writes one `brief: generated` log line with `calls`, `attempts`, estimated input tokens, provider tokens, cost and model (server AC-37)
- [ ] `scripts/check.sh contracts` prints no diff (both `brief.ts` copies identical)
- [ ] `pnpm deps:validate` passes in server and client; the onion and frontend-architecture greps print no new line
- [ ] No file under `server/src/db/migrations/**` changed; no new migration
- [ ] The client P3 lane (T5, S13, commit C6) runs by default (cross-model F1). The run may skip it only on the user's explicit decision. In that case the verification report lists client AC-5, AC-19, AC-25, AC-26, AC-27 and the explanation case of AC-28 as **open**, not covered.

## Requirements review

- Resolved before approval:
  - AC-17 severities → CRITICAL > WARNING > SUGGESTION.
  - `missing` / `trimmed` → fixed string lists.
  - Over budget → AC-40.
  - AC-18 → direct attachments of enabled agents only.
  - Stale intent → a stored `ready` intent is used even when stale.
- Resolved by the cross-model review: every "Accepted" row of [the review](m5-pr-brief.cross-model-review.md) is applied as its Decision column says.
  - F1: P3 runs by default; the DoD and Execution sections below.
  - F2: T2 › server AC-11 (service).
  - F3: T2 › server AC-17 and AC-18 (service).
  - F4: T2 › server AC-36, three cases.
  - F5: S3 `promptTokens`; T2 budget tests.
  - F6: T2 › server AC-29 table.
  - F7: T3 › server AC-1, old-shape row.
  - F8: T3 › server AC-39.
  - F9: T5 › `OverviewTab.p3.test.tsx`.
  - F10: T4 › `FileCard.test.tsx`, plus the T6 marker.
  - F11: T5 › `helpers.p3.test.ts`.
  - F12: T4 / T5 › client AC-28.
  - F13: T3 › server AC-7.
  - F14 (in part): T2 › server AC-25 and AC-26 pairs.
  - SI-1: server AC-41 → S2, S3.
  - SI-2: server AC-29 grammar → S4.
- Resolved by the final spec round (decided by the user: "always fits, never refuse for size"):
  - AC-40 symbol cut → S3 cut 8.
  - AC-20 endpoints/crons with callers → S3 cut 3.
  - AC-41 token caps, totals/enum cap and instruction cap → S2, S3.
  - Tests AC-40 (b) and AC-41 (a, b, instructions ≤ 2,000) → T2.
- Recommendations accepted, all planning choices:
  - container getters and narrow ports — S2, S6
  - `latestReviewPerAgent` export — S2
  - `enabledContextAttachments` — S2
  - two named errors — S2
  - 60 s `AbortSignal.timeout` — S5
  - server-only `BriefGeneration` — S3
  - `focus` prop on the shared diff viewer — S11
  - step order — whole plan
  - test split and e2e `09-pr-brief` — T1–T6
- Plan decision: client AC-18 [P3] (a risk click opens Files changed) is built in the P1 lane (S9). Client AC-30 [P1]
  requires every risk to be a button "naming the file and line it opens", so the P1 button has to open it.
- Plan decision (corrected after the plan-verifier's first run, gap #18): server AC-41 names ten caps owned by other modules — nine M3 intent constants and repo-intel's `MAX_SIGNATURE_CHARS`.
  - **Original premise, wrong:** `brief/constants.ts` would import those through the modules' indexes, so no number would be copied. But `server/.dependency-cruiser.cjs:19` classes every module `constants.ts` as DOMAIN (ring 0), and `domain-is-pure` forbids that import.
  - **Decision (main session, accepting the implementer's solution):** `brief/constants.ts` mirrors the ten values as its own named constants.
  - **Drift guard:** `server/test/brief-caps.test.ts` imports the real exports from `intent/index.ts` and `repo-intel/index.ts` and fails when any mirror differs.
  - Values no module has (issue label 200, blast summary 300, symbol kind 20, 50 symbols, the token caps) are brief constants.
  - The token caps are computed in code from the character caps (`Math.ceil(chars / 2)`, a path `Math.ceil(chars / 3)`), not written as separate literals.

## Context found

- `pr_brief` table (`pr_id` uuid PK → `pull_requests.id` cascade, `json` jsonb not null), unused today — `server/src/db/schema/reviews.ts:98`. No migration needed.
- Current `PrBrief` = `{ intent, blast, risks: Risks, history }`, identical in both copies, read by nothing (only `client/src/lib/types.ts:33` re-exports the type; nothing in `reviewer-core/src` or `mcp-server/src`) — `server/src/vendor/shared/contracts/brief.ts` (end of file). `Risk` (`kind: string`, `title`, `explanation`, `severity: high|medium|low`, `file_refs: string[]`) stays.
- `IntentRiskKind` = `security | dependency | performance | data | api_contract | config | other` — `server/src/vendor/shared/contracts/review-api.ts:107`; `PrIntentRecord` (status `ready|failed`, `sources: IntentSource[]` with `label`) — same file `:125`.
- M3 intent caps — `server/src/modules/intent/constants.ts:7,18,73-84`; none exported from `intent/index.ts` today:
  - `MAX_TITLE_CHARS` (300), `MAX_ISSUES` (5), `MAX_INTENT_TEXT` (600)
  - `MAX_SCOPE_ITEMS` (8), `MAX_SCOPE_ITEM_CHARS` (200)
  - `MAX_RISK_AREAS` (5), `MAX_RISK_LABEL_CHARS` (80), `MAX_RISK_PATHS` (3), `MAX_RISK_PATH_RAW_CHARS` (300)
- repo-intel `MAX_SIGNATURE_CHARS` (120) — `server/src/modules/repo-intel/constants.ts:53`, already public through `repo-intel/index.ts` (`export * from './constants.js'`).
- dependency-cruiser classes `src/modules/<m>/constants.ts` as DOMAIN, together with `domain.ts` — `server/.dependency-cruiser.cjs:19`. So `domain-is-pure` applies to `brief/constants.ts`.
- `BlastRadius` = `{ changed_symbols: { name, file, kind }[], downstream: { symbol, callers[], endpoints_affected[], crons_affected[] }[], summary, degraded?, reason?, caller_limit? }`. Endpoints and crons are attributed per symbol through its callers (`mapBlastResult`) — `server/src/vendor/shared/contracts/brief.ts`, `server/src/modules/blast/domain.ts`.
- `BlastService` built inside the blast plugin — `server/src/modules/blast/routes.ts:20`; `forPull(ws, prId) → BlastRadius` (404 on unknown PR, `emptyBlast('no_data')` with no files) — `server/src/modules/blast/service.ts:20`.
- Intent store `IntentRepository.get(prId)` built in the container's `intentService` — `server/src/platform/container.ts:212`; `intent/index.ts` exports only a type.
- `latestReviewPerAgent(reviews)` (M3 rule) — `server/src/modules/smart-diff/domain.ts:61`; `smart-diff/index.ts` exports only `classifyFile` (`domain.ts:46`).
- `reviewsForPull(prId) → ReviewRecord[]` newest first with findings — `server/src/modules/reviews/repository.ts:45` (`container.reviewRepo`).
- Pull reads `getById(ws, id)` (title, body, headSha, repoId) and `filesAndCommits(prId)` (`PrFile`: path, additions, deletions, patch|null) — `server/src/modules/pulls/repository.ts:81`, `:162`.
- Agent attachments: `agent_context_docs`, `agents.enabled` — `server/src/db/schema/agents.ts:33`, `:76`; `AgentsRepository.contextUsage` does not filter by `enabled` — `server/src/modules/agents/repository.ts:330`.
- Clone read: `ProjectContextService.readForRun(ws, repoId, paths) → { cloned, commit, docs: {path, content|null}[] }` — `server/src/modules/project-context/service.ts:85` (`container.projectContextService`).
- `resolveFeatureModel(settings, ws, id)` — `server/src/modules/settings/feature-models.ts:51`; `risk_brief` default `openai`/`gpt-4.1` — `server/src/vendor/shared/contracts/platform.ts:59`.
- `StructuredRequest` has `maxRetries`, `timeoutMs`, `signal`, `maxTokens`; `StructuredResult.attempts` — `server/src/vendor/shared/adapters.ts:56`, `:76`. The OpenAI adapter loops `maxRetries + 1` attempts and passes `signal` per request — `server/src/adapters/llm/openai.ts:88`. On a schema failure it throws `StructuredOutputError` (`reviewer-core/src/llm/structured.ts`).
- `wrapUntrusted(label, content)` — `reviewer-core/src/prompt.ts:36`; imported as `from '@devdigest/reviewer-core'` in a domain file (`server/src/modules/intent/domain.ts:1`).
- Tokenizer port `{ count(text) }`, `TiktokenTokenizer` (`cl100k_base`, lazily loaded, falls back to `ceil(chars / 4)` only if the encoder fails to load) — `server/src/adapters/tokenizer/index.ts`; `container.tokenizer`.
- Errors: `NotConfiguredError` → 409 `not_configured`; `ValidationError` and `ExternalServiceError` have fixed codes — `server/src/platform/errors.ts:36-61`.
- Reasoning-model check `/^(gpt-5|o1|o3|o4)/` lives privately in `server/src/adapters/llm/openai.ts:24` (an adapter; a module cannot import it).
- Demo PR #483 `Add partial refunds endpoint`, headSha `b4e83c0f9a21`, files `src/api/refunds.ts` (new), `test/refunds.test.ts` (new), `src/app.ts` (hunks `+6,3` → lines 6–8 and `+25,3` → lines 25–27) — `server/src/db/seed-demo-prs.ts:146`; seeded by `seedDemoPrs` — `server/src/db/seed.ts:557`.
- `MockLLMProvider` (records `calls` with each request, fixtures keyed by schema name, `id` `openai|anthropic`) — `server/src/adapters/mocks.ts:60`; `ContainerOverrides.llm` takes one provider per id — `server/src/platform/container.ts:74`.
- Client: Overview — `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/OverviewTab.tsx`; URL param setter keeps one key at a time — `.../[number]/page.tsx:75`; `DiffTab` takes no file/line, groups open by `isGroupOpenByDefault` — `.../_components/DiffTab/DiffTab.tsx:60,193`; `FileCard` opens by size only — `client/src/components/diff-viewer/FileCard/FileCard.tsx:41`; `VerdictBanner({ verdict, summary, score, findingsCount, blockers })` — `.../_components/VerdictBanner/VerdictBanner.tsx:12`; IntentCard risk chips in `IntentCard/_components/RiskAreas` via `ReadyBody`.
- Client: hook pattern `usePrIntent` / `useRecomputeIntent` with `meta: { errorUi: "inline" }` — `client/src/lib/hooks/intent.ts`; keys in `client/src/lib/hooks/query-keys.ts:39`; `MESSAGES` lacks `brief` — `client/src/test/render.tsx:21`; `messages/en/brief.json` has unused `unavailable` / `unavailableHint`; `SEV` tokens keyed `CRITICAL|WARNING|SUGGESTION|INFO` — `client/src/vendor/ui/primitives/tokens.ts:6`; Settings models section id `models` (`/settings/models`) — `client/src/app/settings/[section]/_components/SettingsView/constants.ts:3`; `ApiError.code` — `client/src/lib/api.ts:10`.
- INSIGHTS that shape this plan:
  - `server/INSIGHTS.md` 2026-11-28 — LLM output schemas have no `.min/.max`; clamp in the server; reasoning models need ≥ 16k output tokens.
  - `server/INSIGHTS.md` 2026-11-29 — cap author text before any regex; bound quantifiers; prefer `split`/`indexOf`.
  - `server/INSIGHTS.md` 2026-11-26 — an adapter built from a secret (`container.llm`) is injected as a resolver.
  - `server/INSIGHTS.md` 2026-11-26 — a type shared by domain and ports is declared in `domain.ts`.
  - `server/INSIGHTS.md` 2026-11-29 (smart diff) — the latest-review rule already has three copies; do not add a fourth.
  - `server/INSIGHTS.md` 2026-11-29 (intent) — route 200/404 tests live in `*.it.test.ts`, because `getContext` needs a DB.
  - `server/INSIGHTS.md` 2026-11-28 — validation failures answer 422 `validation_error`.
  - `server/INSIGHTS.md` 2026-11-23 — a seeded block needs its own idempotency check; #482's reviews must not change.
  - `server/INSIGHTS.md` 2026-12-06 — pass `null`, not `undefined`, to a test helper's default parameter to mean "no row".
  - `client/INSIGHTS.md` 2026-11-29 — a new namespace must be added to `MESSAGES` in `src/test/render.tsx`.
  - `client/INSIGHTS.md` 2026-11-28 — query keys only in `query-keys.ts`; a mutation with its own error UI sets `meta.errorUi: "inline"`; use `mutate(vars, { onSuccess })`.
  - `client/INSIGHTS.md` 2026-11-28 — component tests use `renderWithProviders` + `mockApi`, never `vi.mock` of hooks.
  - `client/INSIGHTS.md` 2026-11-29 — `fireEvent`, not `user-event`.
  - `client/INSIGHTS.md` 2026-12-05 — `getByRole("status")` matches the toast region too.
  - `client/INSIGHTS.md` 2026-12-06 — `noUncheckedIndexedAccess` (`arr[0]?.`); `Icon.X`, not `<Icon name>`; a child component folder may not import its parent's `constants`/`helpers`.
  - `client/INSIGHTS.md` 2026-11-28 — no literal `<…>` in ICU messages.
  - `client/INSIGHTS.md` 2026-11-22 — severity colours come from `SEV`, and their label text from `messages/en`.
  - `client/INSIGHTS.md` 2026-11-22 — a vitest filter with `[repoId]` matches nothing; filter by a name fragment.
  - `e2e/INSIGHTS.md` 2026-11-29 — seeded #482 has no `patch`; flows must not change #482's reviews.
- Docs vs code disagreements: `server/src/modules/index.ts` comment lists "brief/context/onboarding" as one later module; the plan adds `brief` alone. No other disagreement found.

## Affected packages and modules

| Package | Module / route / page | New or changed | Spec ACs |
|---|---|---|---|
| server + client | `vendor/shared/contracts/brief.ts` (both copies) | changed: `PrBrief`, new `ReviewFocusItem`, `BriefResponse` | server AC-8, AC-34 |
| server | `platform/errors.ts` | changed: `UnprocessableError`, `UpstreamError` | server AC-10, AC-36 |
| server | `modules/smart-diff/index.ts` | changed: export `latestReviewPerAgent` | server AC-17 |
| server | `modules/intent/index.ts` | changed: export the nine M3 cap constants (read by the drift guard test) | server AC-41 |
| server | `modules/agents/repository.ts` | changed: `enabledContextAttachments` | server AC-18, AC-26 |
| server | `modules/brief/` (`constants`, `domain`, `ports`, `service`, `repository`, `routes`, `index`) | new | server AC-1…AC-41 except AC-39 |
| server | `platform/container.ts`, `modules/blast/routes.ts` (wiring line), `modules/index.ts` | changed | server AC-5, AC-7, AC-14, AC-16 |
| server | `db/seed.ts`, `db/seed-demo-prs.ts` | changed: brief for #483 | server AC-39 |
| client | `lib/hooks/brief.ts`, `lib/hooks/query-keys.ts`, `lib/hooks/index.ts` (`lib/api.ts` unchanged: `api.get/post`) | new / changed | client AC-3, AC-20, AC-21, AC-23 |
| client | `messages/en/brief.json`, `messages/en/shell.json`, `src/test/render.tsx` | changed | client AC-29, AC-16 |
| client | `pulls/[number]/_components/OverviewTab/_components/PrBriefCard/` | new | client AC-2…AC-12, AC-18, AC-20…AC-30 |
| client | `OverviewTab`, `IntentCard` (+ `ReadyBody`) | changed | client AC-1, AC-13, AC-14, AC-19 |
| client | `components/diff-viewer` (`DiffViewer`, `FileCard`, `CodeLine`, `helpers.ts`) | changed: optional `focus` | client AC-15, AC-16, AC-17 |
| client | `pulls/[number]/page.tsx`, route `helpers.ts`, `DiffTab`, `SmartDiffGroup` | changed: `?tab=diff&file=&line=` | client AC-14, AC-15, AC-17 |
| e2e | `specs/09-pr-brief.flow.json` | new | client AC-15, AC-16, AC-20 |

## Constraints applied

- Onion rings — `onion-architecture`, `server/AGENTS.md`:
  - `brief/domain.ts` is pure. It takes the token counter as a function argument and imports only `zod`, `@devdigest/shared` and `@devdigest/reviewer-core` (`wrapUntrusted`).
  - `service.ts` imports only `domain`, `constants`, its own `ports`, `platform/errors.ts` and `smart-diff/index.ts`.
  - `repository.ts` alone imports Drizzle and `db/schema`.
  - `routes.ts` reads the context, calls one service method and does nothing else.
  - The service is built in `platform/container.ts` and never imports the container, not even as a type.
- Constants for AC-41 — onion, `server/.dependency-cruiser.cjs:19`: a module's `constants.ts` is DOMAIN (ring 0), like `domain.ts`.
  - `domain-is-pure` forbids it from importing another module, including that module's `index.ts`.
  - `brief/constants.ts` therefore **mirrors** the ten caps owned by intent and repo-intel as its own named constants.
  - `server/test/brief-caps.test.ts` imports the real exports and fails on drift. Tests are outside `deps:validate`.
  - `brief/domain.ts` functions still take the caps as an argument (`InputCaps`).
- No cross-module internals — `onion-architecture`:
  - blast is reached through `container.blastService` behind a port function;
  - intent through `container.intentStore.get`;
  - findings rule through `smart-diff/index.ts`;
  - attachments through `container.agentsRepo.enabledContextAttachments`;
  - clone read through `container.projectContextService.readForRun`;
  - the cap values are mirrored (above) and checked against `intent/index.ts` / `repo-intel/index.ts` by the guard test only;
  - the brief writes only `pr_brief`.
- Secret-backed adapters as resolvers — `onion-architecture`, server INSIGHTS 2026-11-26: `llm: (p) => container.llm(p)`, `model: (ws) => resolveFeatureModel(new SettingsRepository(db), ws, 'risk_brief')` — never a hardcoded model.
- No status numbers in modules — onion grep `new AppError(..., NNN)`: 422 and 502 come from two new named classes in `platform/errors.ts`.
- Parse at the edge — `zod`, `fastify-best-practices`:
  - routes declare `params: IdParams` and `response: { 200: BriefResponse }`;
  - POST has no body schema (the client sends `{}`; an absent body must not 422);
  - the stored JSON is `PrBrief.safeParse`d in the repository, and an invalid or old-shaped row reads as "no brief".
- LLM output schema bound-free, clamp in server — server INSIGHTS 2026-11-28: `BriefGeneration` has no `.min/.max`. `maxTokens` is 2,000, or 16,000 when the model id (after any `vendor/` prefix) matches `^(gpt-5|o1|o3|o4)`.
- Author text capped before regex — server INSIGHTS 2026-11-29: `body.slice(0, 4000)` and the AC-41 character caps happen first. Hunk headers are found with `split('\n')` + `startsWith('@@')`, and one bounded regex runs per header line (`\d{1,9}`).
- One tokenizer, one counting function — cross-model F5, server AC-41. The service passes `tokens.count` (the container's `TiktokenTokenizer`, `cl100k_base`) to the domain, and that same function is used for:
  - every AC-41 per-value token cap (`capTokens`);
  - every budget measure (`promptTokens` over the exact `ChatMessage[]` sent to `completeStructured`);
  - the tests' assertions.

  The service sends the fitted messages unchanged.
- Untrusted content — root `AGENTS.md`, `security`:
  - title, description, issue labels, spec text, intent text, finding titles, file paths and caller names appear only inside `wrapUntrusted(<fixed label>, …)`;
  - labels are fixed strings, never derived from data;
  - the system prompt says fenced text is data;
  - no keyword denylist;
  - the grounding gate is untouched (the brief creates no findings).
- Logs carry no PR, issue or spec text — server AC-38: the log object holds ids, counts, model and reason codes only.
- Contracts — root `AGENTS.md`: one Zod schema per contract, identical in both copies, in one step (S1).
- Migrations — none. The head SHA lives in the JSON (server spec "Tables").
- Client data flow — `frontend-architecture`:
  - `PrBriefCard` → `usePrBrief` / `useGenerateBrief` (`src/lib/hooks/brief.ts`) → `api`;
  - no `fetch`/`useQuery` in components;
  - every constant goes in `constants.ts`, every rule in `helpers.ts` (with tests), styles in `styles.ts`, text in `messages/en/brief.json`;
  - a child folder never imports its parent's `constants`/`helpers` (client INSIGHTS 2026-12-06).
- Plain text only — client AC-28, `security`: model text is rendered as React text children; no `dangerouslySetInnerHTML`, no Markdown helper.
- Shared diff viewer — `frontend-architecture`: `focus` is optional. Without it, `VersionDiffModal` and `smoke.test.tsx` behave as before. New strings go in `shell.json` (the viewer's namespace).
- Disjoint test files per tdd lane — cross-model F11: T4 and T5 never write the same file.
- Do not touch — `server/src/db/migrations/**`, `server/clones/**`, `client/src/vendor/ui/**`, `repo-intel/pipeline/**`, `.env`, every `specs/` folder (the spec-creator owns them).

## Steps

Test files are written by the `test-writer` in the tdd steps T1–T6 before the implementer steps run. Every test
title starts with its AC-ID: `it('server AC-5: invokes completeStructured exactly once …')` /
`it('client AC-2: shows "No brief yet" and Generate brief …')`. Implementer steps list those files as
`existing (tdd) — do not modify`. The exact cases each file holds are under "Tests" below. The test-writer writes
every case listed there.

### T1. Tests first — contract

- Package / layer: server (test of the shared contract)
- ACs: server AC-34, AC-8
- Context:
  - server AC-34: the brief routes answer with bodies that parse against the shared brief response contract, whose `PrBrief` has `summary` and `review_focus` in both copies.
  - server AC-8: the stored brief carries its own output and input metadata only (head SHA, generation time, provider/model, missing, trimmed), with no `intent`/`blast`/`history`; `missing`/`trimmed` are plain string lists, so `missing: ['other:new']` parses.
- Agent: test-writer (tdd) — Lane: contracts
- Files: `server/test/brief-contract.test.ts` (new)
- Do: the cases under "Tests".
- Tests: this step
- Skills: zod
- Depends on: —
- Check: `scripts/check.sh server test -- test/brief-contract.test.ts` (fails until S1)

### T2. Tests first — server domain and service (unit)

- Package / layer: server / domain + service
- ACs: server AC-2 (unit), AC-3, AC-5–AC-33, AC-35–AC-38, AC-40, AC-41
- Context: the server spec ACs are quoted in S3, S4 and S5 below. Write each test from the AC text and its `Verify:` line in `server/specs/M5-pr-brief.md`, including AC-40 (a)/(b) and AC-41 (a)/(b), plus the cross-model cases listed under "Tests" (F2–F6, F14).
- Agent: test-writer (tdd) — Lane: server
- Files:
  - `server/test/brief-domain.test.ts` (new) — pure functions of S3 and S4
  - `server/test/brief-service.test.ts` (new) — `new BriefService({ ...fakes })` with hand-written in-memory ports and counting / deferred / throwing LLM fakes that capture each request
- Do:
  - one `it` per AC (several for AC-36, AC-25, AC-26, AC-40 and AC-41) as listed under "Tests";
  - use the names and signatures from S3–S5 exactly;
  - every budget and token-cap test counts with one real `TiktokenTokenizer` instance from `src/adapters/tokenizer/index.ts`, passed as the `count` function — the same function given to the code under test;
  - pass `null`, not `undefined`, to a fake for "no row" (server INSIGHTS 2026-12-06);
  - never call a real provider.
- Tests: this step
- Skills: onion-architecture
- Depends on: T1
- Check: `scripts/check.sh server test -- test/brief-domain.test.ts test/brief-service.test.ts` (fails until S3–S5)

### T3. Tests first — server integration

- Package / layer: server / routes + repository + seed
- ACs: server AC-1, AC-2, AC-4, AC-7, AC-18 (enabled filter), AC-34, AC-39
- Context:
  - AC-1: GET with no stored brief → 200 `{ brief: null, stale: false }` (also for an old-shaped row, F7).
  - AC-2: GET with a stored brief → returned with 0 LLM and 0 GitHub calls.
  - AC-4: unknown PR id → 404 on GET and POST.
  - AC-7: provider/model from the workspace's `risk_brief` setting, else `openai`/`gpt-4.1` (two POST cases, F13).
  - AC-34: response parses against the route schema.
  - AC-39: the seed stores one brief for #483 and leaves an existing brief untouched (F8).
  - AC-18: only enabled agents' direct attachments count.
- Agent: test-writer (tdd) — Lane: server
- Files:
  - `server/test/brief.it.test.ts` (new) — `buildApp({ overrides })` + `app.inject`; LLM overrides `MockLLMProvider('openai')` and `MockLLMProvider('anthropic')`, each with a `PrBriefGeneration` fixture; GitHub mock
  - `server/test/brief-sources.it.test.ts` (new) — `AgentsRepository.enabledContextAttachments` on real Postgres
  - `server/test/brief-seed.it.test.ts` (new) — the seed
- Do: the cases under "Tests". Use `test/helpers/pg.ts`. For the AC-39 hunk check, import `newSideRanges` from `src/modules/brief/domain.ts`.
- Tests: this step
- Skills: onion-architecture, drizzle-orm-patterns
- Depends on: T1
- Check: `scripts/check.sh server typecheck` (the `it` lane needs Docker — the main session runs it after S6/S7)

### T4. Tests first — client P1/P2

- Package / layer: client / components, helpers, hooks
- ACs: client AC-1–AC-4, AC-6–AC-18, AC-20–AC-24, AC-28 (all fields shown in P1), AC-29, AC-30
- Context: client ACs are quoted in S8–S12. Use `renderWithProviders` + `mockApi` (no `vi.mock` of hooks), `fireEvent`, `new ApiErrorReply(502|409, { error: { code, message } })`. `mockApi` records pathnames only. `scrollIntoView` is not in jsdom: stub `Element.prototype.scrollIntoView = vi.fn()` and assert which element it was called on through `mock.contexts`.
- Agent: test-writer (tdd) — Lane: client
- Files (owned by T4 only):
  - `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard/PrBriefCard.test.tsx` (new)
  - `.../PrBriefCard/helpers.test.ts` (new)
  - `.../_components/OverviewTab/OverviewTab.test.tsx` (new)
  - `.../_components/IntentCard/IntentCard.test.tsx` (add cases)
  - `.../_components/DiffTab/DiffTab.test.tsx` (add cases)
  - `.../[number]/helpers.test.ts` (add cases)
  - `client/src/components/diff-viewer/helpers.test.ts` (add cases)
  - `client/src/components/diff-viewer/FileCard/FileCard.test.tsx` (new)
- Do: the cases under "Tests"; names and props from S8–S12.
- Tests: this step
- Skills: react-testing-library, frontend-architecture
- Depends on: T1
- Check: `scripts/check.sh client test -- PrBriefCard OverviewTab IntentCard DiffTab FileCard` (fails until S8–S12)

### T5. Tests first — client P3 (runs by default)

- Package / layer: client / components
- ACs: client AC-5, AC-19, AC-25, AC-26, AC-27, AC-28 (expanded explanation)
- Context: quoted in S13. Cross-model F9: client AC-19 is tested where navigation is owned (`OverviewTab`). F11: P3 helper cases have their own file. F12: the expanded risk's explanation is plain text.
- Agent: test-writer (tdd) — Lane: client-p3
- Files (owned by T5 only, disjoint from T4):
  - `.../PrBriefCard/PrBriefCard.p3.test.tsx` (new)
  - `.../PrBriefCard/helpers.p3.test.ts` (new)
  - `.../_components/OverviewTab/OverviewTab.p3.test.tsx` (new)
- Do: the cases under "Tests".
- Tests: this step
- Skills: react-testing-library
- Depends on: T1 (no file shared with T4, so T4 and T5 may run in parallel)
- Check: `scripts/check.sh client test -- p3.test` (fails until S13)

### T6. e2e flow

- Package / layer: e2e
- ACs: client AC-15, AC-16, AC-20
- Context:
  - client AC-20: with a stored brief, the page shows it after one GET and no POST (e2e: seeded #483 brief visible after reload).
  - client AC-15: a `file` param opens that file expanded.
  - client AC-16: a rendered `line` scrolls into view and is marked.
  - The flow reads seeded data only and never clicks Generate or Refresh (no model call).
- Agent: test-writer (tdd) — Lane: e2e
- Files: `e2e/specs/09-pr-brief.flow.json` (new)
- Do:
  1. Open `{BASE}/` → wait `--url /pulls` → find text `Add partial refunds endpoint` click → wait `--url /pulls/483` → `wait --load networkidle`.
  2. Wait `--text` for the seeded brief summary (exact text from S7) and `Review focus`.
  3. `open` the current URL again (reload) and wait for the summary again (client AC-20).
  4. `find role button click --name "Open src/app.ts line 7"` → wait `--url tab=diff` → wait `--url file=src` → wait `--text "refundRoutes"`.
  5. `find label "Jump target"` (the marker's accessible name, S11). If agent-browser can check that an element is visible, do so for the marker (F10). If it cannot, `find label` is the assertion, and the Test Report says so.
- Tests: this step
- Skills: — (read `e2e/README.md` for the flow format)
- Depends on: —
- Check: none in the step (run by the main session: `./scripts/e2e.sh`)

### S1. Contract: reshape `PrBrief` in both shared copies

- Package / layer: contracts
- ACs: server AC-34, AC-8
- Context:
  - server AC-34 (both copies of `brief.ts` carry `summary` and `review_focus`).
  - server AC-8 (no copies of intent or blast in the stored brief; `missing`/`trimmed` plain strings).
  - Root `AGENTS.md`: one Zod schema per contract, both copies identical; `reviewer-core` type-checks against the server copy.
- Agent: implementer — Lane: contracts
- Files: `server/src/vendor/shared/contracts/brief.ts`, `client/src/vendor/shared/contracts/brief.ts`
- Do: replace the composed `PrBrief` with the shape under "Contracts and data". Add `ReviewFocusItem` and `BriefResponse`. Keep `Intent`, `BlastRadius`, `Risk`, `Risks`, `PrHistory` and `SmartDiff` unchanged. Update the file's header comment. The two files must be byte-identical.
- Tests: existing (tdd): `server/test/brief-contract.test.ts` — do not modify
- Skills: zod
- Depends on: T1
- Check: `scripts/check.sh contracts` · `scripts/check.sh server typecheck test -- test/brief-contract.test.ts` · `scripts/check.sh client typecheck` · `scripts/check.sh reviewer-core typecheck`
- Commit: C1

### S2. Server prerequisites outside the brief module

- Package / layer: server / platform + other modules' public surface
- ACs: server AC-10, AC-36 (error classes); AC-17 (findings rule); AC-18, AC-26 (attachments); AC-41 (caps)
- Context:
  - server AC-10: no stored changed files → 422 `no_changed_files`, no model call.
  - server AC-36: model failure/timeout/invalid output → 502 `brief_failed`.
  - server AC-17: findings come from each agent's latest review (M3 smart-diff rule).
  - server AC-18: direct attachments of enabled agents only; skill-inherited documents are neither included nor counted.
  - server AC-41: the intent caps are `MAX_TITLE_CHARS`, `MAX_INTENT_TEXT`, `MAX_SCOPE_ITEMS`, `MAX_SCOPE_ITEM_CHARS`, `MAX_RISK_AREAS`, `MAX_RISK_LABEL_CHARS`, `MAX_RISK_PATHS`, `MAX_RISK_PATH_RAW_CHARS` and `MAX_ISSUES` from the M3 intent. The symbol-name cap is repo-intel's `MAX_SIGNATURE_CHARS`, already exported by `repo-intel/index.ts` (no change there).
  - These exports are consumed by the drift guard test `server/test/brief-caps.test.ts` (S3), not by `brief/constants.ts`, which mirrors the values because it is ring 0 (gap #18).
  - Onion: no numeric status in modules; another module only through its `index.ts` or a container-wired port; server INSIGHTS 2026-11-29 forbids a fourth copy of the latest-review rule.
- Agent: implementer — Lane: server
- Files: `server/src/platform/errors.ts`, `server/src/modules/smart-diff/index.ts`, `server/src/modules/intent/index.ts`, `server/src/modules/agents/repository.ts`
- Do:
  - `errors.ts`: add `export class UnprocessableError extends AppError { constructor(code: string, message: string, details?: unknown) { super(code, message, 422, details) } }` and `export class UpstreamError extends AppError` (same signature, 502).
  - `smart-diff/index.ts`: `export { classifyFile, latestReviewPerAgent } from './domain.js';`.
  - `intent/index.ts`: `export { MAX_TITLE_CHARS, MAX_INTENT_TEXT, MAX_SCOPE_ITEMS, MAX_SCOPE_ITEM_CHARS, MAX_RISK_AREAS, MAX_RISK_LABEL_CHARS, MAX_RISK_PATHS, MAX_RISK_PATH_RAW_CHARS, MAX_ISSUES } from './constants.js';` (values unchanged; read by `server/test/brief-caps.test.ts`).
  - `AgentsRepository.enabledContextAttachments(workspaceId: string, repoId: string): Promise<{ agentId: string; path: string }[]>` — `agent_context_docs` inner join `agents` where `agents.workspace_id = ws`, `agent_context_docs.repo_id = repoId`, `agents.enabled = true`, ordered by `path`. It returns ids and paths only.
- Tests: existing (tdd): `server/test/brief-sources.it.test.ts` — do not modify (run in S6's it check)
- Skills: onion-architecture, drizzle-orm-patterns
- Depends on: S1
- Check: `scripts/check.sh server typecheck deps test -- test/smart-diff-domain.test.ts test/intent-domain.test.ts test/error-envelope.test.ts`
- Commit: C2

### S3. Brief domain — input caps, facts, prompt, budget, missing inputs

- Package / layer: server / domain
- ACs: server AC-3, AC-8, AC-11–AC-26 (rules), AC-40, AC-41
- Context:
  - AC-11: no line of a hunk body in the prompt.
  - AC-12: every changed file with path, additions, deletions, smart-diff role and new-side ranges from `@@` headers only (`@@ -10,4 +12,7 @@` → `12-18`).
  - AC-13: a `ready` intent adds intent, in/out of scope, change type and risk areas.
  - AC-14: blast summary, changed symbols, callers (name, file, line).
  - AC-15: title, plus description cut to 4,000 chars before any regex (64 KB of `\r` renders in < 50 ms).
  - AC-16: issue sources' reference and title (the `label`).
  - AC-17: findings (file, line, severity, title), CRITICAL > WARNING > SUGGESTION.
  - AC-18: at most 3 attached docs, union of enabled agents' direct attachments de-duplicated by path, ordered by number of enabled agents attaching directly (desc) then path.
  - AC-19: system + user ≤ 8,000 tokens (`cl100k_base`) for every input, reached by the caps of AC-41 and the cuts of AC-20 and AC-40.
  - AC-20: cut order until it fits:
    1. specs (last first);
    2. finding facts;
    3. blast callers together with the endpoints and crons attributed through them (keep the summary and changed symbols);
    4. files beyond the top 100 by changed lines (keep totals);
    5. description down to 1,000 chars.
  - AC-21: the budget cuts never touch title, intent or instructions; title and intent are only capped once, on input, by AC-41.
  - AC-22: each cut listed once in `trimmed`, values only `specs`, `findings`, `blast_callers`, `files`, `description`, `hunk_ranges`, `blast_symbols`.
  - AC-23: untrusted values only inside `wrapUntrusted`.
  - AC-24/25/26: missing-input rules.
  - AC-40: after every AC-20 cut, still over →
    1. at most 20 ranges per file, then `+N more`;
    2. drop the file with the fewest changed lines, below 100 files, totals kept;
    3. at most the first 50 changed symbols, then `+N more`, and fewer down to none while still over.

    It never refuses for size.
  - AC-41, applied before budgeting, keeping the start of each value:
    - **character caps**: title ≤ 300; intent text ≤ 600; in-scope and out-of-scope ≤ 8 items each, each ≤ 200; risk areas ≤ 5, label ≤ 80, ≤ 3 paths of ≤ 300; ≤ 5 issue labels, each ≤ 200; blast summary ≤ 300; each changed symbol name ≤ 120, file ≤ 300, kind ≤ 20;
    - **token caps** (`cl100k_base`) on each core value: character cap ÷ 2 rounded up (title 150, intent 300, scope item 100, risk label 40, issue label 100, blast summary 150, description 500 at its 1,000-char floor); a risk-area path ÷ 3 (100);
    - totals line and enum values ≤ 100 tokens; fixed instructions (system prompt, headings, fence markers, separators at maximum item counts) ≤ 2,000 tokens;
    - so the capped core is ≤ 7,000 tokens. None of these caps is listed in `trimmed`.
  - AC-3: stale when stored `head_sha` ≠ PR head.
  - Ring rule for `constants.ts` (gap #18, decided by the main session): `server/.dependency-cruiser.cjs:19` classes `brief/constants.ts` as DOMAIN, and `domain-is-pure` forbids importing `intent/index.ts` or `repo-intel/index.ts` from it. The ten caps those modules own are therefore mirrored here, and `server/test/brief-caps.test.ts` fails when a mirror differs from the real export.
  - INSIGHTS: cap before regex (2026-11-29); bound-free LLM schema (2026-11-28); shared types in `domain.ts` (2026-11-26).
- Agent: implementer — Lane: server
- Files: `server/src/modules/brief/constants.ts` (new), `server/src/modules/brief/domain.ts` (new), `server/test/brief-caps.test.ts` (new; drift guard, added during the run and accepted by the main session)
- Do (`constants.ts`; every number named; imports nothing from other modules):
  - `BRIEF_BUDGET_TOKENS = 8000`, `MAX_DESCRIPTION_CHARS = 4000`, `CUT_DESCRIPTION_CHARS = 1000`
  - `MAX_FILES_KEPT = 100`, `MAX_RANGES_PER_FILE = 20`, `MAX_SYMBOLS_LISTED = 50`, `MAX_SPECS = 3`
  - `MAX_RISKS = 5`, `MAX_FOCUS = 7`, `MAX_SUMMARY_CHARS = 800`, `MAX_TITLE_CHARS_OUT = 80`, `MAX_REASON_CHARS = 200` (output clamps, AC-33)
  - mirrored caps, guarded by `brief-caps.test.ts`: `M3_MAX_TITLE_CHARS = 300`, `M3_MAX_INTENT_TEXT = 600`, `M3_MAX_SCOPE_ITEMS = 8`, `M3_MAX_SCOPE_ITEM_CHARS = 200`, `M3_MAX_RISK_AREAS = 5`, `M3_MAX_RISK_LABEL_CHARS = 80`, `M3_MAX_RISK_PATHS = 3`, `M3_MAX_RISK_PATH_RAW_CHARS = 300`, `M3_MAX_ISSUES = 5`, `REPO_INTEL_MAX_SIGNATURE_CHARS = 120`
  - brief-only input caps: `MAX_ISSUE_LABEL_CHARS = 200`, `MAX_BLAST_SUMMARY_CHARS = 300`, `MAX_SYMBOL_KIND_CHARS = 20`
  - `TOKENS_PER_CHAR_DIVISOR = 2`, `PATH_TOKENS_PER_CHAR_DIVISOR = 3`, `MAX_TOTALS_ENUM_TOKENS = 100`, `MAX_INSTRUCTION_TOKENS = 2000`
  - `BRIEF_INPUT_CAPS: InputCaps`:
    - character caps from the mirrored and brief-only constants — `title`, `intent`, `scopeItems`, `scopeItemChars`, `riskAreas`, `riskLabelChars`, `riskPaths`, `riskPathChars`, `issues`, `issueLabelChars`, `blastSummaryChars`, `symbolNameChars` (`REPO_INTEL_MAX_SIGNATURE_CHARS`), `symbolFileChars` (`M3_MAX_RISK_PATH_RAW_CHARS`), `symbolKindChars`;
    - `tokens` — each derived as `Math.ceil(chars / TOKENS_PER_CHAR_DIVISOR)`, the risk path as `Math.ceil(chars / PATH_TOKENS_PER_CHAR_DIVISOR)`, the description from `CUT_DESCRIPTION_CHARS`.
  - `BRIEF_TIMEOUT_MS = 60_000`, `BRIEF_MAX_TOKENS = 2000`, `BRIEF_MAX_TOKENS_REASONING = 16_000`, `BRIEF_TEMPERATURE = 0.2`
  - `BRIEF_SCHEMA_NAME = 'PrBriefGeneration'`
  - `FINDING_SEVERITY_RANK` (CRITICAL 0, WARNING 1, SUGGESTION 2)
  - fixed fence labels: `pr-title`, `pr-description`, `issue`, `intent`, `project-doc`, `finding`, `file-path`, `blast`
  - the `MISSING` / `TRIMMED` value lists from "Contracts and data"
- Do (`server/test/brief-caps.test.ts`): `server AC-41: the mirrored caps equal the M3 intent and repo-intel constants`. It imports `* from '../src/modules/intent/index.js'`, `MAX_SIGNATURE_CHARS` from `../src/modules/repo-intel/index.js` and the brief constants, and asserts each of the ten mirrors equals its source.
- Do (`domain.ts`, pure, exported; every function that measures takes `count: (text: string) => number`):
  - `BriefGeneration` Zod schema (bound-free): `{ summary: string, risks: { kind: string, title: string, explanation: string, severity: RiskSeverity, file_refs: string[] }[], review_focus: { file: string, line: number, reason: string }[] }`.
  - `type InputCaps` (fields as above, declared here because `constants.ts` and the service both use it).
  - `type LineRange = { start: number; end: number }`; `newSideRanges(patch: string | null | undefined): LineRange[]` — split on `\n`, keep lines starting `@@`, match `^@@ -\d{1,9}(?:,\d{1,9})? \+(\d{1,9})(?:,(\d{1,9}))? @@`, count defaults to 1, count 0 gives no range, range = `start..start+count-1`.
  - `capTokens(text: string, maxTokens: number, count): string` — returns `text` when `count(text) ≤ maxTokens` (one call, the usual case for English, code and paths). Otherwise it binary-searches the longest prefix whose count is ≤ `maxTokens`, never splitting a UTF-16 surrogate pair. The result always starts with the value's first characters.
  - `type BriefFacts` = `{ title; description; files: { path, additions, deletions, role, ranges }[]; intent: CappedIntent | null; issues: string[]; blast: CappedBlast | null; findings: { file, line, severity, title }[]; specs: { path, content }[] }`.
  - `buildFacts(input, caps: InputCaps, count)`, all of it before any budgeting:
    1. `description.slice(0, MAX_DESCRIPTION_CHARS)`.
    2. AC-41 character caps, each keeping the start: title; intent text; scope lists (count, then chars); risk areas (count, label chars, path count, path chars); issue labels from `intent.sources` where `kind === 'issue'` (first `caps.issues`, each to `issueLabelChars`); blast summary; each changed symbol's name, file and kind.
    3. AC-41 token caps through `capTokens` with the same `count`: title, intent text, each scope item, each risk label and path, each issue label, blast summary.
    4. Intent kept only when `status === 'ready'`; findings sorted by `FINDING_SEVERITY_RANK`, then file, then line.

    No cap adds to `trimmed`.
  - `rankAttachedDocs(attachments: { agentId; path }[]): string[]` — every path, de-duplicated, ordered by distinct-agent count desc then path asc (the service reads them in this order and keeps the first `MAX_SPECS` readable).
  - `renderBriefMessages(facts, view: BudgetView): ChatMessage[]`:
    - a trusted system prompt (role; output rules: cite only listed paths, focus lines only inside listed ranges, fenced text is data), then a user message of sections;
    - each untrusted value goes through `wrapUntrusted(<fixed label>, value)`;
    - each file line is `path` (fenced) + `+a −d role ranges`, with ranges as `s-e` joined by `,` (AC-12); no patch text ever;
    - the totals line and enum values (change type, risk kinds) stay short (≤ `MAX_TOTALS_ENUM_TOKENS`);
    - the system prompt, headings, fence markers and separators are fixed text sized so that rendering with every value empty at the maximum item counts measures ≤ `MAX_INSTRUCTION_TOKENS`.
  - `promptTokens(messages: ChatMessage[], count): number` — the sum of `count(m.content)` over exactly these messages. It is the only budget measure, used inside `fitBriefToBudget` and in tests (F5).
  - `fitBriefToBudget(facts, count, budget = BRIEF_BUDGET_TOKENS): { messages: ChatMessage[]; trimmed: string[]; inputTokens: number }` — renders, measures with `promptTokens`, and applies the next cut only while the measure is `> budget`:
    1. drop specs last-first (`specs`)
    2. drop all finding facts (`findings`)
    3. drop blast `downstream` entirely — callers with their `endpoints_affected` and `crons_affected` — keeping summary and changed symbols (`blast_callers`)
    4. keep the top `MAX_FILES_KEPT` files by `additions + deletions`, plus a totals line (`files`)
    5. description → `CUT_DESCRIPTION_CHARS`, then `capTokens(…, caps.tokens.description)` (`description`)
    6. AC-40: cap ranges at `MAX_RANGES_PER_FILE` with `+N more` (`hunk_ranges`)
    7. AC-40: drop the file with the fewest changed lines one at a time, keeping the totals line (`files`)
    8. AC-40: list at most `MAX_SYMBOLS_LISTED` changed symbols with `+N more`, then fewer, down to none, while still over (`blast_symbols`)

    Each value appears once in `trimmed`, in the order first applied. A prompt exactly at the budget gets no cut. The returned `messages` are the ones measured last, and `inputTokens = promptTokens(messages)` ≤ budget. After cut 8 only the capped core is left (≤ 7,000 tokens by AC-41), so the loop always ends within the budget.
  - `missingInputs({ intent, blast, blastFailed, specs: { attached: number; cloned: boolean; read: number } }): string[]`:
    - intent: none → `intent:not_computed`; `failed` → `intent:failed`
    - blast: degraded with a reason → `blast:<reason>`; `caller_limit` set → `blast:caller_limit`; not degraded with no symbols, or a port failure → `blast:no_data`
    - specs: attached 0 → `specs:none_attached`; not cloned → `specs:no_clone`; attached but none read → `specs:none_attached`
  - `isStaleBrief(brief: PrBrief, headSha: string): boolean`.
  - `outputTokenCap(model: string): number` — strips a `vendor/` prefix, tests `^(gpt-5|o1|o3|o4)`.
- Tests: existing (tdd): `server/test/brief-domain.test.ts` — do not modify; drift guard: `server/test/brief-caps.test.ts`
- Skills: onion-architecture, zod, security
- Depends on: S2
- Check: `scripts/check.sh server typecheck deps test -- test/brief-domain.test.ts test/brief-caps.test.ts` (S4's cases in `brief-domain.test.ts` may still fail; that is expected until S4)
- Commit: C2

### S4. Brief domain — output validation and clamping

- Package / layer: server / domain
- ACs: server AC-27–AC-33 (and AC-40's "AC-31 uses all ranges")
- Context:
  - AC-27: drop a risk file reference whose path is neither a PR changed file nor a blast-map file (changed-symbol files and caller files).
  - AC-28: drop a risk with no reference left.
  - AC-29 (grammar): split a reference at its **last** colon only when the text after it is `N` or `N-M` in decimal digits only (no sign), with N ≥ 1 and M ≥ N; the part before is the path. Otherwise the whole reference is the path. The path must equal a known file exactly: no case folding, no `a/` / `b/` / `./` stripping, no separator normalisation. `src/a.ts:x`, `src/a.ts:0`, `src/a.ts:9-3`, `src/a.ts:+3`, `:12`, `''`, `./src/a.ts`, `b/src/a.ts` and `SRC/a.ts` are removed. A known file literally named `weird:x` is kept whole. The first kept reference is the click target.
  - AC-30: drop a focus item whose file is not a PR changed file.
  - AC-31: drop a focus item whose line is outside every new-side range of its file (a file with no patch drops all its items); all ranges are used, never the capped prompt list (AC-40).
  - AC-32: keep model order.
  - AC-33: clamp to 5 risks, 7 focus items, summary 800, titles 80, reasons 200; a risk kind outside `IntentRiskKind` becomes `other`.
- Agent: implementer — Lane: server
- Files: `server/src/modules/brief/domain.ts`
- Do:
  - `parseFileRef(ref: string, known: ReadonlySet<string>): { path: string; start?: number; end?: number } | null`. It finds the last `:` with `lastIndexOf`. When the suffix matches `^\d{1,9}$` or `^\d{1,9}-\d{1,9}$` with `N ≥ 1` and `M ≥ N`, the path is the prefix and the lines are set; otherwise the path is the whole string. It returns null unless `known.has(path)`, compared exactly.
  - `validateBrief(gen: BriefGeneration, ctx: { prFiles: Map<string, LineRange[]>; blastFiles: Set<string> }): { summary: string; risks: Risk[]; review_focus: ReviewFocusItem[]; stats: { risksKept: number; risksDropped: number; focusKept: number; focusDropped: number } }`.
    - Risk references are parsed against `known = prFiles keys ∪ blastFiles` (AC-27, AC-29); empty risks are dropped (AC-28); kind is mapped (AC-33).
    - Focus is checked against `prFiles` only, with exact path equality, keeping order: file (AC-30), then line inside any range (AC-31, AC-32).
    - Counts and lengths are clamped after filtering (AC-33).
  - `toStoredBrief(validated, meta: { headSha; generatedAt: string; provider; model; missing; trimmed }): PrBrief` — exactly the contract keys (AC-8).
- Tests: existing (tdd): `server/test/brief-domain.test.ts` — do not modify
- Skills: onion-architecture, zod
- Depends on: S3
- Check: `scripts/check.sh server typecheck deps test -- test/brief-domain.test.ts`
- Commit: C2

### S5. Brief ports and service

- Package / layer: server / ports + service
- ACs: server AC-2, AC-3, AC-5–AC-11 (service level), AC-16–AC-18, AC-22, AC-24–AC-26, AC-35–AC-38, AC-40 (POST succeeds for oversized input), AC-41 (caps and counter passed in)
- Context:
  - AC-2: GET returns the stored brief with no LLM/GitHub call.
  - AC-3: stale → `stale: true`, no regeneration.
  - AC-5: POST invokes `completeStructured` exactly once and stores the validated result, replacing the previous one.
  - AC-6: `maxRetries: 0`; one invocation, `attempts: 1` (SDK re-sends without a completion are not calls); log `calls: 1, attempts: 1`.
  - AC-7: provider/model from the workspace `risk_brief` setting, else `openai`/`gpt-4.1`.
  - AC-8: stored keys only.
  - AC-9: a second POST in flight gets the same result from one invocation.
  - AC-10: no stored files → 422 `no_changed_files`, no call.
  - AC-11: the messages sent never contain a hunk body line.
  - AC-16: no GitHub call (the service has no GitHub dependency).
  - AC-17: only each agent's latest review reaches the prompt.
  - AC-18: read docs in rank order, skip unreadable, keep 3.
  - AC-24/25/26: degrade, never fail.
  - AC-35: no key → 409 `not_configured`, message names the Risk Brief model in Settings → Models, no call.
  - AC-36: failure, 60 s timeout or invalid output → 502 `brief_failed`, store unchanged.
  - AC-37: one `brief: generated` log line with PR id, provider/model, `calls`, `attempts`, estimated input tokens, provider tokens in/out, cost, risks and focus kept/dropped, missing, trimmed.
  - AC-38: no PR, issue or spec text in any log line.
  - Onion: the constructor takes one `deps` object of ports; resolvers for LLM and model (server INSIGHTS 2026-11-26).
- Agent: implementer — Lane: server
- Files: `server/src/modules/brief/ports.ts` (new), `server/src/modules/brief/service.ts` (new)
- Do (`ports.ts`):
  - `BriefPulls { getById(ws, id): Promise<{ id; repoId; title; body: string | null; headSha } | undefined>; filesAndCommits(prId): Promise<{ files: PrFile[] }> }`
  - `BriefIntentSource = (prId: string) => Promise<PrIntentRecord | undefined>`
  - `BriefBlastSource = (ws: string, prId: string) => Promise<BlastRadius>`
  - `BriefReviewSource { reviewsForPull(prId): Promise<ReviewRecord[]> }`
  - `BriefAttachmentSource { enabledContextAttachments(ws, repoId): Promise<{ agentId; path }[]> }`
  - `BriefDocReader { readForRun(ws, repoId, paths: readonly string[]): Promise<{ cloned: boolean; docs: { path; content: string | null }[] }> }`
  - `BriefStore { get(prId): Promise<PrBrief | undefined>; save(prId, brief: PrBrief): Promise<void> }`
  - `TokenCounter { count(text): number }`
  - `LlmResolver = (p: Provider) => Promise<LLMProvider>`
  - `FeatureModelResolver = (ws) => Promise<FeatureModelChoice>`
  - `Logger { info(obj, msg); warn(obj, msg) }`
  - `Clock = () => Date`
- Do (`service.ts`, `class BriefService`):
  - `get(ws, prId): Promise<BriefResponse>` — require pull (`NotFoundError`), `store.get`, `stale = brief ? isStaleBrief(brief, pull.headSha) : false`. Nothing else is called.
  - `generate(ws, prId, log?: Logger): Promise<BriefResponse>`:
    1. Require the pull (404).
    2. In-flight `Map<prId, Promise>`: a second caller awaits the same promise (AC-9); the entry is deleted in `finally`.
    3. Load files. Empty → `UnprocessableError('no_changed_files', …)` before anything else (AC-10).
    4. `model(ws)` then `llm(provider)`. A `NotConfiguredError` is rethrown as `NotConfiguredError('The Risk Brief model has no API key — set it in Settings → Models')` (AC-35).
    5. Gather in parallel: intent, blast (a throw → `blastFailed`), reviews → `latestReviewPerAgent` (from `../smart-diff/index.js`) → findings facts, attachments → `rankAttachedDocs` → `readForRun` → first `MAX_SPECS` with non-null content.
    6. Roles via `classifyFile`; ranges via `newSideRanges`.
    7. With `const count = (t: string) => this.deps.tokens.count(t)`: `buildFacts(…, BRIEF_INPUT_CAPS, count)` → `fitBriefToBudget(facts, count)` — one counter for the caps and the budget.
    8. One call with the fitted `messages` unchanged: `completeStructured({ model, schema: BriefGeneration, schemaName: BRIEF_SCHEMA_NAME, messages, temperature, maxTokens: outputTokenCap(model), timeoutMs: BRIEF_TIMEOUT_MS, maxRetries: 0, signal: AbortSignal.timeout(BRIEF_TIMEOUT_MS) })`.
    9. Any throw other than `NotConfiguredError` (provider error, abort/timeout, `StructuredOutputError`) → `log?.warn({ prId, provider, model, calls: 1, error: <error name only> }, 'brief: failed')` then `UpstreamError('brief_failed', 'The brief could not be generated')`, with no `store.save` (AC-36).
    10. `validateBrief` (ctx: PR file → all ranges; blast files = changed-symbol files ∪ caller files) → `toStoredBrief` (`generatedAt: clock().toISOString()`, `missing: missingInputs(...)`, `trimmed`) → `store.save` → log (below) → `{ brief, stale: false }`.
  - Log line: `log?.info({ prId, provider, model: res.model, calls: 1, attempts: res.attempts, inputTokens, tokensIn: res.tokensIn, tokensOut: res.tokensOut, costUsd: res.costUsd, risksKept, risksDropped, focusKept, focusDropped, missing, trimmed }, 'brief: generated')`. No text fields at all (AC-37, AC-38).
- Tests: existing (tdd): `server/test/brief-service.test.ts` — do not modify
- Skills: onion-architecture, security
- Depends on: S2, S4
- Check: `scripts/check.sh server typecheck deps test -- test/brief-service.test.ts test/brief-domain.test.ts`
- Commit: C3

### S6. Brief store, container wiring, routes, registration

- Package / layer: server / repository + composition root + routes
- ACs: server AC-1, AC-2, AC-4, AC-7, AC-34 (and the wiring for AC-14, AC-16, AC-17, AC-18)
- Context:
  - AC-1: GET with no brief → 200 `{ brief: null, stale: false }`; an old-shaped row reads as no brief.
  - AC-2: stored brief, 0 LLM/GitHub calls.
  - AC-4: 404 on both routes for an unknown PR.
  - AC-7: model from `resolveFeatureModel(settings, ws, 'risk_brief')`.
  - AC-34: route response schema `BriefResponse`.
  - Fastify: schema in route options, handler = `getContext` + one service call; INSIGHTS 2026-11-26: an absent body must not 422 (no body schema on POST).
  - Onion: Drizzle only in `repository.ts`; the service is built in the container.
- Agent: implementer — Lane: server
- Files:
  - `server/src/modules/brief/repository.ts` (new)
  - `server/src/modules/brief/routes.ts` (new)
  - `server/src/modules/brief/index.ts` (new)
  - `server/src/modules/index.ts`
  - `server/src/platform/container.ts`
  - `server/src/modules/blast/routes.ts` (wiring line only)
- Do:
  - `BriefRepository implements BriefStore`:
    - `get` selects `pr_brief.json` by `pr_id` and returns `PrBrief.safeParse(json).data` (an invalid or old-shaped row → `undefined`);
    - `save` is an upsert on `pr_id` (`onConflictDoUpdate` set `json`).
  - Container:
    - `get intentStore()` (one `IntentRepository`, also used by `intentService`);
    - `get blastService()` (`new BlastService({ pulls, intel: this.repoIntel, repos, github: () => this.github() })`);
    - `get briefService()` with `pulls: this.pullStore`, `intent: (id) => this.intentStore.get(id)`, `blast: (ws, id) => this.blastService.forPull(ws, id)`, `reviews: this.reviewRepo`, `attachments: this.agentsRepo`, `docs: this.projectContextService`, `store: new BriefRepository(this.db)`, `tokens: this.tokenizer`, `llm: (p) => this.llm(p)`, `model: (ws) => resolveFeatureModel(new SettingsRepository(this.db), ws, 'risk_brief')`, `clock: () => new Date()`.
  - `blast/routes.ts`: `const service = container.blastService;` replaces the local `new BlastService(...)` (no behaviour change).
  - `brief/routes.ts`:
    - `GET /pulls/:id/brief` and `POST /pulls/:id/brief`, `schema: { params: IdParams, response: { 200: BriefResponse } }`;
    - handlers `const { workspaceId } = await getContext(container, req); return container.briefService.get(...)` / `.generate(workspaceId, req.params.id, req.log)`.
  - `index.ts`: `export type { BriefService } from './service.js';`.
  - Register `brief` in `modules/index.ts`.
- Tests: existing (tdd): `server/test/brief.it.test.ts`, `server/test/brief-sources.it.test.ts` — do not modify
- Skills: onion-architecture, fastify-best-practices, drizzle-orm-patterns
- Depends on: S5
- Check: `scripts/check.sh server typecheck deps test -- test/brief-service.test.ts test/routes-smoke.test.ts test/blast-service.test.ts`, then from `server/` the onion greps (each prints nothing new):
  - `grep -rnE "container\.db|\.db\.(select|insert|update|delete|query|execute)" src/modules --include='routes.ts' | grep -v "Repository("`
  - `grep -rnE "new AppError\([^)]*, *[0-9]{3}" src/modules`

  The it lane (`scripts/check.sh server it -- test/brief.it.test.ts test/brief-sources.it.test.ts`) needs Docker and is run by the main session.
- Commit: C3

### S7. Seed a stored brief for demo PR #483

- Package / layer: server / db seed
- ACs: server AC-39 (data for client AC-15, AC-16, AC-20 e2e)
- Context:
  - server AC-39: the seed stores one brief for #483 with its stored head SHA, and risks and focus items citing its files and lines inside its seeded hunks. An existing brief is left untouched.
  - server INSIGHTS 2026-11-23: each seeded block has its own idempotency check; #482 is not touched.
- Agent: implementer — Lane: server
- Files: `server/src/db/seed-demo-prs.ts` (export `DEMO_BRIEF_483`), `server/src/db/seed.ts` (new exported `seedDemoBrief`, called after `seedDemoPrs`)
- Do:
  - `DEMO_BRIEF_483: PrBrief`, built with `PrBrief.parse` so drift fails the seed:
    - `summary`: one plain sentence, e.g. "Adds a partial refunds endpoint guarded against over-refunding, registered in the app; the test covers only the happy path."
    - `head_sha: 'b4e83c0f9a21'`, `provider: 'seed'`, `model: 'seed'`, `generated_at` fixed ISO, `missing: ['intent:not_computed']`, `trimmed: []`
    - two risks with `kind` from `IntentRiskKind` and `file_refs` such as `src/api/refunds.ts:<n>` and `test/refunds.test.ts`
    - three focus items, the first being `{ file: 'src/app.ts', line: 7, reason: … }` (hunk 6–8), the others inside `src/api/refunds.ts` and `test/refunds.test.ts` (new files, ranges `1..len`)
  - `seedDemoBrief(db, repoId)`: find #483's id; `insert(prBrief).values({ prId, json }).onConflictDoNothing()`. It never overwrites an existing row.
  - The e2e flow (T6) uses the exact summary text and the button name `Open src/app.ts line 7`.
- Tests: existing (tdd): `server/test/brief-seed.it.test.ts` — do not modify
- Skills: drizzle-orm-patterns
- Depends on: S6
- Check: `scripts/check.sh server typecheck` (the it lane `scripts/check.sh server it -- test/brief-seed.it.test.ts` is run by the main session, Docker)
- Commit: C4

### S8. Client hooks, messages, test providers

- Package / layer: client / lib + messages
- ACs: client AC-3, AC-20, AC-21, AC-23 (data layer), AC-29
- Context:
  - client AC-3: Generate sends one `POST /pulls/:id/brief`.
  - client AC-20: a stored brief shows after one GET and no POST.
  - client AC-21: Refresh sends one POST and replaces the shown brief.
  - client AC-23: a failure is rendered inline, with no second global toast.
  - client AC-29: every label from `messages/en/brief.json`.
  - client INSIGHTS: keys in `query-keys.ts`; `meta: { errorUi: "inline" }`; add `brief` to `MESSAGES`; no `<…>` in ICU text.
- Agent: implementer — Lane: client
- Files:
  - `client/src/lib/hooks/brief.ts` (new)
  - `client/src/lib/hooks/query-keys.ts`
  - `client/src/lib/hooks/index.ts`
  - `client/messages/en/brief.json`
  - `client/messages/en/shell.json` (the `diffViewer.focusedLine` key used by S11)
  - `client/src/test/render.tsx`
- Do:
  - `queryKeys.prBrief(prId)` = `["pr-brief", prId]`.
  - `usePrBrief(prId)` = `useQuery` GET `/pulls/${prId}/brief`, typed `BriefResponse`, `enabled: !!prId`.
  - `useGenerateBrief(prId)` = `useMutation` POST `/pulls/${prId}/brief` with `{}`, `onSuccess: setQueryData(queryKeys.prBrief(prId), res)`, `meta: { errorUi: "inline" }`.
  - `brief.json`: delete `unavailable` and `unavailableHint` (unused; they contradict the Generate flow); keep `block.*`, `noRisks`, `why.*`. Add:
    - `card.title` "PR Brief", `card.empty` "No brief yet", `card.generate` "Generate brief", `card.generating` "Generating brief…", `card.refresh` "Refresh", `card.retry` "Retry"
    - `card.summary` "Summary", `card.risks` "Risk areas", `card.focus` "Review focus", `card.noFocus` "No reading order is available — browse Files changed."
    - `card.stale` "Out of date — new commits since this brief"
    - `card.error` "Couldn't generate the brief: {reason}", `card.notConfigured` "The Risk Brief model has no API key.", `card.notConfiguredLink` "Set it in Settings → Models"
    - `card.openAt` "Open {file} line {line}", `card.openFile` "Open {file}"
    - `missing.*` one phrase per value (e.g. `blastIndexFailed` "Generated without blast radius: repository not indexed"; `blastIndexPartial` / `blastCallerLimit` worded "Blast radius partial: …") plus `missing.generic` "Generated without {input}: {reason}"
    - `trimmed.*` one phrase per value (including `hunkRanges` and `blastSymbols`) plus `trimmed.generic`
    - P3 keys (used by S13): `card.fileNotInDiff` "File not in this PR's diff", `card.expand` / `card.collapse`, `severity.high|medium|low`, `kind.*`
  - `shell.json`: `diffViewer.focusedLine` "Jump target".
  - `render.tsx`: import `brief.json` and add `brief` to `MESSAGES`.
- Tests: existing (tdd): covered through `PrBriefCard.test.tsx` — do not modify
- Skills: frontend-architecture, react-best-practices
- Depends on: S1
- Check: `scripts/check.sh client typecheck lint deps`
- Commit: C5

### S9. `PrBriefCard` (P1/P2 states, risks, focus)

- Package / layer: client / component
- ACs: client AC-2, AC-3, AC-4, AC-6–AC-12, AC-18, AC-20–AC-24, AC-28–AC-30
- Context:
  - AC-2: no brief → "No brief yet" + Generate brief.
  - AC-3: click → one POST.
  - AC-4: in flight → Generate/Refresh disabled + progress label.
  - AC-6 [P2]: refresh keeps the old brief visible, dimmed, with the label.
  - AC-7: summary, Risk areas, Review focus.
  - AC-8: each risk's title and first file reference.
  - AC-9: focus `file:line` + reason, in order.
  - AC-10: no risks → "No notable risks flagged."
  - AC-11 [P2]: no focus → message pointing to Files changed.
  - AC-12: a note per missing/trimmed input with its reason.
  - AC-18 (built here, see Requirements review): a risk click opens Files changed on its first reference, `line` = the start of `N` or `N-M`, none for a bare path.
  - AC-20: shown after one GET, no POST.
  - AC-21: Refresh in the block header → one POST, replaces.
  - AC-22 [P2]: `stale: true` → "Out of date — new commits since this brief" next to Refresh.
  - AC-23: failure → reason + Retry, previous brief kept.
  - AC-24: 409 `not_configured` → message + link to Settings → Models.
  - AC-28: model text (summary, titles, explanations, reasons, paths) as plain text.
  - AC-29: labels from `brief.json`.
  - AC-30: each focus item and risk is a keyboard-reachable button whose accessible name names file and line ("Open src/a.ts line 12").
  - Non-functional: focus returns to the Generate/Refresh button after a generation ends.
  - frontend-architecture: `.tsx` is a view; rules in `helpers.ts`, maps in `constants.ts`, styles in `styles.ts`.
- Agent: implementer — Lane: client
- Files: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard/` — `PrBriefCard.tsx`, `constants.ts`, `helpers.ts`, `styles.ts`, `index.ts` (all new)
- Do:
  - Props: `{ prId: string; onOpenFile: (file: string, line: number | null) => void }`. It calls `usePrBrief` / `useGenerateBrief` and uses `mutate(undefined, { onSettled: refocus })`.
  - `helpers.ts`: `parseRiskRef(ref) → { file; line: number | null }` (the same grammar as server AC-29, so `weird:x` stays whole); `missingNotes(missing, trimmed) → { key: string; values: Record<string, string> }[]` (known value → its key, unknown → `generic` with input/reason); `briefErrorKind(error) → 'not_configured' | 'failed'` (reads `ApiError.code`).
  - `constants.ts`: `MISSING_KEY` and `TRIMMED_KEY` maps (including `blast_symbols`), `SETTINGS_MODELS_HREF = "/settings/models"`.
  - UI from the `@devdigest/ui` barrel (`Card`/`SectionLabel`/`Button` as available), dimmed style in `styles.ts`, text only through `t()`, no HTML injection.
- Tests: existing (tdd): `.../PrBriefCard/PrBriefCard.test.tsx`, `.../PrBriefCard/helpers.test.ts` — do not modify
- Skills: frontend-architecture, react-best-practices, security
- Depends on: S8
- Check: `scripts/check.sh client typecheck lint deps test -- PrBriefCard`, then from `client/` greps 1, 2, 4 and 6 of the `frontend-architecture` skill ("Check before you finish") print no line under `PrBriefCard/`
- Commit: C5

### S10. Overview: brief above the cards, intent chips hidden, focus callback

- Package / layer: client / components
- ACs: client AC-1, AC-13, AC-14 (component side)
- Context:
  - client AC-1: the PR Brief block sits above the Intent and Blast radius cards (DOM order).
  - client AC-13: while a brief is shown, the Intent card hides its risk-area chips; without a brief they show.
  - client AC-14: a focus click leads to `?tab=diff&file=<path>&line=<n>`. The page owns the URL (S12); here the click calls `onOpenFile`.
  - client INSIGHTS 2026-11-26: edits to a file with inline declarations move only what they touch.
- Agent: implementer — Lane: client
- Files:
  - `.../_components/OverviewTab/OverviewTab.tsx`, `.../OverviewTab/styles.ts`
  - `.../_components/IntentCard/IntentCard.tsx`, `.../IntentCard/_components/ReadyBody/ReadyBody.tsx`
- Do:
  - `OverviewTab` gains `onOpenFile: (file: string, line: number | null) => void`. It renders `<PrBriefCard prId onOpenFile />` first inside the cards column. It reads `usePrBrief(prId)` to get `briefShown = !!data?.brief` and passes `hideRiskAreas={briefShown}` to `IntentCard`.
  - `IntentCard` / `ReadyBody` accept `hideRiskAreas?: boolean` and skip `<RiskAreas>` when it is true.
- Tests: existing (tdd): `.../OverviewTab/OverviewTab.test.tsx`, `.../IntentCard/IntentCard.test.tsx` — do not modify
- Skills: frontend-architecture, react-best-practices
- Depends on: S9
- Check: `scripts/check.sh client typecheck lint deps test -- OverviewTab IntentCard`
- Commit: C5

### S11. Shared diff viewer: optional `focus` (open, scroll, mark)

- Package / layer: client / shared component (`src/components/diff-viewer`)
- ACs: client AC-15, AC-16, AC-17
- Context:
  - client AC-15: with a `file` param the file shows expanded, also in a collapsed role group (the group part is S12).
  - client AC-16 [P2]: a rendered `line` scrolls into view and is marked.
  - client AC-17 [P2]: a line that is not rendered → scroll to the file header.
  - client INSIGHTS 2026-11-29: the viewer knows no `prReview` namespace; its strings are in `shell`.
  - Without `focus` the viewer must render exactly as before (`VersionDiffModal`, `smoke.test.tsx`).
- Agent: implementer — Lane: client
- Files:
  - `client/src/components/diff-viewer/DiffViewer/DiffViewer.tsx`
  - `.../FileCard/FileCard.tsx`
  - `.../CodeLine/CodeLine.tsx`
  - `.../helpers.ts`, `.../styles.ts`, `.../index.ts` (export the `DiffFocus` type)
- Do:
  - `type DiffFocus = { path: string; line: number | null }` in `helpers.ts`, plus `focusLineKey(line, renderedKeys): string | null` (`RIGHT:<line>` when rendered, else null).
  - `DiffViewer` takes `focus?: DiffFocus | null` and passes `focused={focus?.path === f.path}` and `focusLine` to the matching `FileCard`.
  - `FileCard`:
    - when `focused`, set `open` to true (initial state and an effect on `focused`);
    - after opening, in an effect, call `scrollIntoView({ block: "center" })` on the `CodeLine` element whose key is `focusLineKey(...)`; only when that is null, call it on the header button (refs);
    - pass `focused` to that `CodeLine`.
  - `CodeLine`: `focused?: boolean` adds the marker style (from `styles.ts`, CSS variables) and a visible element with `aria-label={t("diffViewer.focusedLine")}`.
- Tests: existing (tdd): `client/src/components/diff-viewer/helpers.test.ts`, `.../FileCard/FileCard.test.tsx` — do not modify
- Skills: frontend-architecture, react-best-practices
- Depends on: S8
- Check: `scripts/check.sh client typecheck lint deps test -- diff-viewer FileCard smoke`
- Commit: C5

### S12. PR page and Files changed: `?tab=diff&file=&line=`

- Package / layer: client / route
- ACs: client AC-14, AC-15, AC-17 (wiring)
- Context:
  - client AC-14: a focus (or risk) click sets the URL to `?tab=diff&file=<path>&line=<n>` (no `line` when null).
  - client AC-15: Files changed with a `file` param shows that file expanded, including in a collapsed role group (docs/boilerplate are collapsed by default).
  - A shared or reloaded URL opens the same place.
  - `next-best-practices`: read params with `useSearchParams`, write with `router.replace`.
- Agent: implementer — Lane: client
- Files:
  - `.../[number]/page.tsx`, `.../[number]/helpers.ts`
  - `.../_components/DiffTab/DiffTab.tsx`, `.../DiffTab/helpers.ts`
  - `client/src/app/repos/[repoId]/pulls/[number]/_components/SmartDiffGroup/SmartDiffGroup.tsx` (pass-through of `focus` to its `DiffViewer`; gap #39)
- Do:
  - Route `helpers.ts`: `diffDeepLinkQuery(current: string, file: string, line: number | null): string` (sets `tab=diff`, `file`, `line` or deletes `line`, keeps other params) and `readDiffFocus(params: URLSearchParams): DiffFocus | null` (a `line` that is not a positive integer → null).
  - `page.tsx`: `onOpenFile` = `router.replace(\`/repos/${repoId}/pulls/${number}?${diffDeepLinkQuery(search.toString(), file, line)}\`)` passed to `OverviewTab`; `focus={readDiffFocus(search)}` passed to `DiffTab`.
  - `DiffTab`: prop `focus?: DiffFocus | null`. `helpers.ts` gets `groupHoldsFocus(groupFiles, focus): boolean`; the group's `open` = `groupOpen[role] ?? (groupHoldsFocus(...) || isGroupOpenByDefault(...))`. `focus` is passed to every `DiffViewer`, including the ones `SmartDiffGroup` renders (it takes an optional `focus` prop and hands it to its `DiffViewer`).
- Tests: existing (tdd): `.../[number]/helpers.test.ts`, `.../DiffTab/DiffTab.test.tsx` — do not modify
- Skills: frontend-architecture, next-best-practices, react-best-practices
- Depends on: S10, S11
- Check: `scripts/check.sh client typecheck lint deps test -- DiffTab helpers page`
- Commit: C5

### S13. Client P3 polish (runs by default)

- Package / layer: client / component
- ACs: client AC-5, AC-19, AC-25, AC-26, AC-27, AC-28 (expanded explanation)
- Context:
  - AC-5: first generation in flight → skeleton.
  - AC-19: a clicked file that is not among this PR's diff files → stay on Overview, toast "File not in this PR's diff".
  - AC-25: `VerdictBanner` above the summary with the newest verdict review's verdict and PR score, without that review's own summary.
  - AC-26: risk expand control shows the explanation, `aria-expanded="true"`.
  - AC-27: risk icon colour from `SEV` by severity (high → CRITICAL, medium → WARNING, low → SUGGESTION) and icon by intent risk kind.
  - AC-28: the explanation shown on expand is plain text.
  - client INSIGHTS 2026-11-22: `SEV` colours, label text from messages.
  - Cross-model F1: this lane is part of the run. It runs **after** the client lane, because it edits `PrBriefCard`, `OverviewTab` and `page.tsx`. Only the user may skip it, and then its ACs are reported open.
- Agent: implementer — Lane: client-p3
- Files: `.../PrBriefCard/PrBriefCard.tsx`, `.../PrBriefCard/constants.ts`, `.../PrBriefCard/helpers.ts`, `.../PrBriefCard/styles.ts`, `.../OverviewTab/OverviewTab.tsx`, `.../[number]/page.tsx`
- Do:
  - `Skeleton` while `isPending && !data?.brief` (AC-5).
  - `OverviewTab` gets `diffFiles: string[]` from the page (`pr.files` paths). Its open handler checks `diffFiles.includes(file)`; when the file is not there, it calls `toast(t("card.fileNotInDiff"))` and does **not** call `onOpenFile` (AC-19).
  - `usePrReviews(prId)` in `PrBriefCard` → `newestVerdictReview(reviews)` (helper) → `<VerdictBanner verdict score findingsCount blockers summary={null} />` (AC-25).
  - Per-risk `<button aria-expanded>` toggling its explanation, rendered as a text child (AC-26, AC-28).
  - `RISK_SEVERITY_SEV` and `RISK_KIND_ICON` maps in `constants.ts`, with an accessible severity label from `severity.*` (AC-27).
- Tests: existing (tdd): `.../PrBriefCard/PrBriefCard.p3.test.tsx`, `.../PrBriefCard/helpers.p3.test.ts`, `.../OverviewTab/OverviewTab.p3.test.tsx` — do not modify
- Skills: frontend-architecture, react-best-practices
- Depends on: S12
- Check: `scripts/check.sh client typecheck lint deps test -- PrBriefCard OverviewTab`
- Commit: C6

## Commit boundaries

The main session commits after the plan-verifier passes (`run-plan` step 8), one commit per stage, staging only the
files listed. Message suffix: `(M5, SPEC-03)`.

| Commit | Message | Contents |
|---|---|---|
| C0 | `docs(pr-brief): spec and plan` | `server/specs/M5-pr-brief.md`, `client/specs/M5-pr-brief.md`, `server/specs/README.md`, `client/specs/README.md`, `docs/plans/m5-pr-brief.md`, `docs/plans/m5-pr-brief.cross-model-review.md` — **docs only, first, before any feature code** |
| C1 | `feat(shared): PrBrief with summary and review_focus` | S1 + T1 (`brief.ts` ×2, `server/test/brief-contract.test.ts`) |
| C2 | `feat(brief): input caps, prompt facts, token budget and output validation` | S2, S3, S4 + `server/test/brief-domain.test.ts`, `server/test/brief-caps.test.ts` |
| C3 | `feat(brief): brief service, store and routes` | S5, S6 + `server/test/brief-service.test.ts`, `brief.it.test.ts`, `brief-sources.it.test.ts` |
| C4 | `feat(seed): stored brief on demo PR #483` | S7 + `server/test/brief-seed.it.test.ts` |
| C5 | `feat(pr-brief): PR Brief block and Files changed deep link` | S8–S12 + their T4 tests |
| C6 | `feat(pr-brief): brief polish — skeleton, not-in-diff toast, verdict, expand, severity` | S13 + T5 tests (part of the run; absent only if the user explicitly skipped P3) |
| C7 | `test(e2e): PR brief flow on #483` | T6 (`e2e/specs/09-pr-brief.flow.json`) |

Docs written later by the `doc-writer` (server README API map, client README) go in their own `docs(pr-brief): …` commit.

## Traceability

Rows come from both specs' Traceability tables; the plan adds steps, tests and commits. "›" = file › test title prefix.
Server tests are in `server/test/`. Client paths are shortened: `PBC` = `.../OverviewTab/_components/PrBriefCard`,
`OT` = `.../_components/OverviewTab`.

| AC | Source (from spec) | Step(s) | Test (file › name) | Verify (from spec) | Commit |
|---|---|---|---|---|---|
| server AC-1 | flow step 1 | S6 | `brief.it.test.ts › server AC-1` (empty table; old-shape row, F7) | it | C3 |
| server AC-2 | flow step 5; P1 reload | S5, S6 | `brief-service.test.ts › server AC-2`; `brief.it.test.ts › server AC-2` | it | C3 |
| server AC-3 | cache tied to SHA | S3, S5 | `brief-service.test.ts › server AC-3` | unit | C3 |
| server AC-4 | unknown PR | S5, S6 | `brief.it.test.ts › server AC-4` | it | C3 |
| server AC-5 | one call | S5 | `brief-service.test.ts › server AC-5` | unit | C3 |
| server AC-6 | answer 3 | S5 | `brief-service.test.ts › server AC-6` | unit | C3 |
| server AC-7 | model from `risk_brief` | S5, S6 | `brief-service.test.ts › server AC-7`; `brief.it.test.ts › server AC-7` (override; default, F13) | unit | C3 |
| server AC-8 | SHA in JSON; fixed `missing` list | S1, S4, S5 | `brief-contract.test.ts › server AC-8`; `brief-service.test.ts › server AC-8` | unit | C1, C3 |
| server AC-9 | double click | S5 | `brief-service.test.ts › server AC-9` | unit | C3 |
| server AC-10 | answer 12 | S2, S5 | `brief-service.test.ts › server AC-10` | unit | C2, C3 |
| server AC-11 | no hunk bodies | S3, S5 | `brief-domain.test.ts › server AC-11`; `brief-service.test.ts › server AC-11` (captured messages, F2) | unit | C2, C3 |
| server AC-12 | answer 1 | S3 | `brief-domain.test.ts › server AC-12` | unit | C2 |
| server AC-13 | intent input | S3 | `brief-domain.test.ts › server AC-13` | unit | C2 |
| server AC-14 | blast input | S3, S6 | `brief-domain.test.ts › server AC-14` | unit | C2 |
| server AC-15 | INSIGHTS 2026-11-29 | S3 | `brief-domain.test.ts › server AC-15` | unit | C2 |
| server AC-16 | answer 5 | S3, S5 | `brief-domain.test.ts › server AC-16`; `brief-service.test.ts › server AC-16` | unit | C2, C3 |
| server AC-17 | answer 2 (CRITICAL > WARNING > SUGGESTION) | S2, S3, S5 | `brief-domain.test.ts › server AC-17`; `brief-service.test.ts › server AC-17` (latest per agent, F3) | unit | C2, C3 |
| server AC-18 | answer 6 (direct, enabled, skip unreadable) | S2, S3, S5 | `brief-domain.test.ts › server AC-18`; `brief-service.test.ts › server AC-18` (exact fixture, F3); `brief-sources.it.test.ts › server AC-18` | unit | C2, C3 |
| server AC-19 | budget, every input | S3 | `brief-domain.test.ts › server AC-19` | unit | C2 |
| server AC-20 | cut order (callers with endpoints/crons) | S3 | `brief-domain.test.ts › server AC-20` (boundary + full order, F5; endpoints and crons gone with callers) | unit | C2 |
| server AC-21 | never cut by the budget | S3 | `brief-domain.test.ts › server AC-21` | unit | C2 |
| server AC-22 | explicit degradation | S3, S5 | `brief-domain.test.ts › server AC-22`; `brief-service.test.ts › server AC-22` | unit | C2, C3 |
| server AC-23 | `wrapUntrusted` | S3 | `brief-domain.test.ts › server AC-23` | unit | C2 |
| server AC-24 | intent missing | S3, S5 | `brief-service.test.ts › server AC-24` | unit | C3 |
| server AC-25 | blast missing / partial | S3, S5 | `brief-service.test.ts › server AC-25` (unavailable; partial, F14) | unit | C3 |
| server AC-26 | specs missing | S2, S3, S5 | `brief-service.test.ts › server AC-26` (none_attached; no_clone, F14) | unit | C3 |
| server AC-27 | answer 9 | S4 | `brief-domain.test.ts › server AC-27` | unit | C2 |
| server AC-28 | every risk has a file | S4 | `brief-domain.test.ts › server AC-28` | unit | C2 |
| server AC-29 | answer 8; grammar (SI-2) | S4 | `brief-domain.test.ts › server AC-29` (Verify cases + path-identity table, F6) | unit | C2 |
| server AC-30 | answer 9 | S4 | `brief-domain.test.ts › server AC-30` | unit | C2 |
| server AC-31 | answer 1 | S3, S4 | `brief-domain.test.ts › server AC-31` | unit | C2 |
| server AC-32 | reading order | S4 | `brief-domain.test.ts › server AC-32` | unit | C2 |
| server AC-33 | clamp | S4 | `brief-domain.test.ts › server AC-33` | unit | C2 |
| server AC-34 | contract in both copies | S1, S6 | `brief-contract.test.ts › server AC-34`; `brief.it.test.ts › server AC-34`; `scripts/check.sh contracts` | it | C1, C3 |
| server AC-35 | answer 18 | S5 | `brief-service.test.ts › server AC-35` | unit | C3 |
| server AC-36 | LLM failure | S2, S5 | `brief-service.test.ts › server AC-36` (provider error; timeout/abort; schema failure, F4) | unit | C3 |
| server AC-37 | visible in logs | S5 | `brief-service.test.ts › server AC-37` | unit | C3 |
| server AC-38 | security | S5 | `brief-service.test.ts › server AC-38` | unit | C3 |
| server AC-39 | answer 19 | S7 | `brief-seed.it.test.ts › server AC-39` (idempotent; existing brief untouched, F8) | it | C4 |
| server AC-40 | budget last cuts | S3, S4, S5 | `brief-domain.test.ts › server AC-40` (a) ranges/files, (b) 600 symbols; `brief-service.test.ts › server AC-40` | unit | C2, C3 |
| server AC-41 | input caps (SI-1, extended) | S2, S3, S5 | `brief-domain.test.ts › server AC-41` (a) character caps + instructions ≤ 2,000, (b) dense text; `brief-caps.test.ts › server AC-41` (mirrored caps equal the M3 intent and repo-intel constants, gap #18) | unit | C2 |
| client AC-1 | G8 | S10 | `OT/OverviewTab.test.tsx › client AC-1` | component | C5 |
| client AC-2 | `BriefEmpty` | S9 | `PBC/PrBriefCard.test.tsx › client AC-2` | component | C5 |
| client AC-3 | flow step 2 | S8, S9 | `PBC/PrBriefCard.test.tsx › client AC-3` | component | C5 |
| client AC-4 | double click | S9 | `PBC/PrBriefCard.test.tsx › client AC-4` | component | C5 |
| client AC-5 | `BriefSkeleton` (P3) | S13 | `PBC/PrBriefCard.p3.test.tsx › client AC-5` | component | C6 |
| client AC-6 | answer 16 (P2) | S9 | `PBC/PrBriefCard.test.tsx › client AC-6` | component | C5 |
| client AC-7 | P1 sections | S9 | `PBC/PrBriefCard.test.tsx › client AC-7` | component | C5 |
| client AC-8 | risk title + file | S9 | `PBC/PrBriefCard.test.tsx › client AC-8`; `PBC/helpers.test.ts › client AC-8` | component | C5 |
| client AC-9 | focus order | S9 | `PBC/PrBriefCard.test.tsx › client AC-9` | component | C5 |
| client AC-10 | `noRisks` | S9 | `PBC/PrBriefCard.test.tsx › client AC-10` | component | C5 |
| client AC-11 | G11 (P2) | S9 | `PBC/PrBriefCard.test.tsx › client AC-11` | component | C5 |
| client AC-12 | G5 | S8, S9 | `PBC/PrBriefCard.test.tsx › client AC-12`; `PBC/helpers.test.ts › client AC-12` | component | C5 |
| client AC-13 | answer 11 | S10 | `IntentCard.test.tsx › client AC-13`; `OT/OverviewTab.test.tsx › client AC-13` | component | C5 |
| client AC-14 | answer 14 | S10, S12 | `OT/OverviewTab.test.tsx › client AC-14`; `[number]/helpers.test.ts › client AC-14` | component | C5 |
| client AC-15 | collapsed groups | S11, S12 | `DiffTab.test.tsx › client AC-15`; `09-pr-brief.flow.json` | component, e2e | C5, C7 |
| client AC-16 | scroll to line (P2) | S11 | `FileCard.test.tsx › client AC-16` (scroll on the line, F10); `diff-viewer/helpers.test.ts › client AC-16`; `09-pr-brief.flow.json` (marker) | e2e | C5, C7 |
| client AC-17 | G10 (P2) | S11, S12 | `FileCard.test.tsx › client AC-17` | component | C5 |
| client AC-18 | answer 8 (P3, built in P1 for AC-30) | S9 | `PBC/PrBriefCard.test.tsx › client AC-18`; `PBC/helpers.test.ts › client AC-18` | component | C5 |
| client AC-19 | design `goto` (P3) | S13 | `OT/OverviewTab.p3.test.tsx › client AC-19` (toast, `onOpenFile` not called, F9) | component | C6 |
| client AC-20 | P1 reload | S8, S9 | `PBC/PrBriefCard.test.tsx › client AC-20`; `09-pr-brief.flow.json` | component, e2e | C5, C7 |
| client AC-21 | answer 15 | S8, S9 | `PBC/PrBriefCard.test.tsx › client AC-21` | component | C5 |
| client AC-22 | answer 4 (P2) | S9 | `PBC/PrBriefCard.test.tsx › client AC-22` | component | C5 |
| client AC-23 | G4 | S8, S9 | `PBC/PrBriefCard.test.tsx › client AC-23` | component | C5 |
| client AC-24 | answer 18 | S9 | `PBC/PrBriefCard.test.tsx › client AC-24` | component | C5 |
| client AC-25 | `VerdictBanner` (P3) | S13 | `PBC/PrBriefCard.p3.test.tsx › client AC-25`; `PBC/helpers.p3.test.ts › client AC-25` | component | C6 |
| client AC-26 | expand (P3) | S13 | `PBC/PrBriefCard.p3.test.tsx › client AC-26` | component | C6 |
| client AC-27 | `SEV` tokens (P3) | S13 | `PBC/PrBriefCard.p3.test.tsx › client AC-27` | component | C6 |
| client AC-28 | answer 17 | S9, S13 | `PBC/PrBriefCard.test.tsx › client AC-28` (summary, title, reason, path, F12); `PBC/PrBriefCard.p3.test.tsx › client AC-28` (expanded explanation, F12) | component | C5, C6 |
| client AC-29 | `brief.json` labels | S8, S9 | `PBC/PrBriefCard.test.tsx › client AC-29`; fe-arch greps | component | C5 |
| client AC-30 | proposal P2 | S9 | `PBC/PrBriefCard.test.tsx › client AC-30` | component | C5 |

Coverage: 41/41 server ACs and 30/30 client ACs (71 rows). Every row has a step, a test and a commit. The rows for
client AC-5, AC-19, AC-25, AC-26, AC-27 and the explanation case of AC-28 depend on C6. If the user explicitly skips
P3, the verifier reports them as open.

## Contracts and data

- Zod contracts (both copies, `contracts/brief.ts`, byte-identical):
  ```ts
  export const ReviewFocusItem = z.object({ file: z.string(), line: z.number().int(), reason: z.string() });
  export const PrBrief = z.object({
    summary: z.string(),
    risks: z.array(Risk),               // Risk unchanged: kind, title, explanation, severity, file_refs
    review_focus: z.array(ReviewFocusItem),
    head_sha: z.string(),
    generated_at: z.string(),            // ISO
    provider: z.string(),
    model: z.string(),
    missing: z.array(z.string()),        // '<input>:<reason>'
    trimmed: z.array(z.string()),
  });
  export const BriefResponse = z.object({ brief: PrBrief.nullable(), stale: z.boolean() });
  ```
  Removed from `PrBrief`: `intent`, `blast`, `risks: Risks`, `history` (no reader). `Intent`, `BlastRadius`, `Risks`, `PrHistory` and the other exports stay.
- `missing` values (server AC-8): `intent:not_computed`, `intent:failed`, `blast:no_data`, `blast:flag_off`, `blast:index_failed`, `blast:repo_too_large`, `blast:index_partial`, `blast:caller_limit`, `specs:none_attached`, `specs:no_clone`. The client words `blast:index_partial` / `blast:caller_limit` as "partial", and an unknown value gets the generic phrase.
- `trimmed` values (server AC-22): `specs`, `findings`, `blast_callers`, `files`, `description`, `hunk_ranges`, `blast_symbols` — each at most once. The AC-41 input caps (characters and tokens) are never listed.
- Server-only LLM output schema `BriefGeneration` (`brief/domain.ts`, bound-free, schema name `PrBriefGeneration`) — not a shared contract.
- Migration: **no**. `pr_brief (pr_id PK, json)` already exists and is unused; the head SHA is inside the JSON. Nothing under `server/src/db/migrations/**` changes.

## Tests

**Mentor's minimum set** (each test title starts with its AC-ID):

| Requirement | Test |
|---|---|
| exactly one LLM call per generation | `brief-service.test.ts › server AC-5` (counting fake: 1 invocation), `› server AC-6` (captured `maxRetries: 0`; log `calls: 1, attempts: 1`) |
| no hunk bodies in the prompt; input within 8,000 tokens | `brief-service.test.ts › server AC-11` (captured `completeStructured` messages), `brief-domain.test.ts › server AC-11`, `› server AC-19`, `› server AC-20`, `› server AC-40` (a, b), `› server AC-41` (a, b) — real `cl100k_base`, measured on the final messages |
| post-validation drops files not in the PR / blast map | `brief-domain.test.ts › server AC-27`, `› server AC-28`, `› server AC-29` (path-identity table), `› server AC-30`, `› server AC-31` |
| cache: same SHA → no model call; new SHA → stale | `brief-service.test.ts › server AC-2` (same SHA, 0 calls, `stale: false`), `› server AC-3` (SHA a vs b → `stale: true`, 0 calls); `brief.it.test.ts › server AC-2` |
| the response passes the contract | `brief-contract.test.ts › server AC-34`, `brief.it.test.ts › server AC-34` |
| degradation without intent / blast radius | `brief-service.test.ts › server AC-24`, `› server AC-25`, `› server AC-26` |
| generation logs calls, attempts, input tokens and model | `brief-service.test.ts › server AC-37`, `› server AC-38` |

Per file (the test-writer writes every case listed):
- `server/test/brief-contract.test.ts` — full `PrBrief` and `BriefResponse` parse; `missing: ['other:new']` parses; non-integer focus line fails; old `intent/blast/history` keys are not in the parsed output. Covers server AC-8, AC-34.
- `server/test/brief-caps.test.ts` (drift guard, gap #18; written during the run, accepted by the main session) — each of the ten mirrored caps in `brief/constants.ts` equals its export from `intent/index.ts` or `repo-intel/index.ts`. Covers server AC-41.
- `server/test/brief-domain.test.ts` — pure. Every budget and token-cap case uses one real `TiktokenTokenizer`'s `count`, passed both to the code under test and to `promptTokens` for the assertion, on the final `messages` (F5).
  - AC-11: a patch with `SENTINEL_HUNK_BODY` absent from the rendered messages.
  - AC-12 to AC-16 per their Verify lines. AC-15 includes a 64 KB `\r` body rendering under 50 ms.
  - AC-17: CRITICAL before SUGGESTION.
  - AC-18: `rankAttachedDocs` ordering 3/2/1/1/1.
  - AC-19: inputs sized to 20,000 tokens → `promptTokens(messages) ≤ 8,000`.
  - AC-20 (F5):
    - budget = `promptTokens` of the uncut prompt → no cut and `trimmed` empty;
    - budget one token less → only the first needed cut is applied;
    - a fixture that forces every AC-20 cut → `trimmed` in spec order and the final messages ≤ budget;
    - after the `blast_callers` cut, no caller name, endpoint or cron appears, while the summary and changed symbols remain.
  - AC-21: after every cut, title and intent equal their AC-41-capped values, and the system prompt is in full.
  - AC-22: `trimmed` equals `['specs', 'blast_callers']`.
  - AC-23: each untrusted value appears only inside a fence.
  - AC-40:
    - (a) 300 files × 50 hunks with every AC-20 cut → ≤ 8,000 tokens. The range cap (`hunk_ranges`) is applied before any file below 100 is dropped. A file shows 20 ranges and `+30 more`; `trimmed` holds `hunk_ranges` and `files`; `validateBrief` keeps a focus item on that file's 40th hunk.
    - (b) 600 changed symbols with every earlier cut applied → ≤ 8,000 tokens; 50 symbols and `+550 more` are present; `trimmed` holds `blast_symbols`.
  - AC-41:
    - (a) per its Verify line — 20,000-char title, 5,000-char intent, 30 in-scope items of 1,000 chars, 12 risk areas, 9 issue labels of 1,000 chars, a 2,000-char blast summary and a 500-char symbol name, plus every AC-20 / AC-40 cut. Expect ≤ 8,000 tokens. The title's first 300 chars, the intent's first 600, 8 in-scope items of 200, 5 risk areas, 5 issue labels of 200, the summary's first 300 and a 120-char symbol name are present. `trimmed` does not list them.
    - (instructions) render facts with every value empty at the maximum item counts (16 scope items, 5 risk areas × 3 paths, 5 issues) → `promptTokens ≤ 2,000`; the totals line and enum values count ≤ 100.
    - (b) dense text — CJK title, intent, 16 scope items and 5 issue titles at their character caps, risk labels and paths of emoji, plus every cut. Expect ≤ 8,000 tokens; each value's `count` ≤ its token cap (150 / 300 / 100 / 100 / 40 / path 100) and starting with its original first characters; `trimmed` unchanged by the caps.
    - a `capTokens` case: English text under its cap is returned unchanged (one count); an emoji string is cut without splitting a surrogate pair.
  - AC-27, AC-28, AC-30 to AC-33 per their Verify lines.
  - AC-29: the spec's Verify cases (kept: `package.json`, `src/a.ts:12`, `src/a.ts:12-18`, a known file `weird:x`; removed: `src/a.ts:x`, `src/a.ts:0`, `src/a.ts:9-3`, `src/a.ts:+3`, `:12`, `''`, `./src/a.ts`, `b/src/a.ts`, `SRC/a.ts`), plus one table-driven path-identity test (F6):
    - case mismatch;
    - `a/` and `b/` prefixes; `./`;
    - a deleted file (in PR files, no patch): kept as a risk reference, focus item dropped (no new-side ranges);
    - a renamed file's old path: removed;
    - malformed `path:N-M`;
    - a blast-only file: accepted for a risk, rejected for focus.
- `server/test/brief-service.test.ts` — in-memory ports, counting / deferred / throwing LLM fakes that capture each request, a settings fake through `resolveFeatureModel`, a logger fake collecting `[obj, msg]`, fixed clock, the real `TiktokenTokenizer` as `tokens`.
  - AC-2, AC-3, AC-5 to AC-10 per their Verify lines.
  - AC-11 (F2): a real `PrFile.patch` (`@@ -10,4 +12,7 @@` + a body line `SENTINEL_HUNK_BODY`) → the captured `completeStructured` messages contain `12-18` and not the sentinel.
  - AC-16: label in the captured prompt; the service has no GitHub dependency.
  - AC-17 (F3): agent A's older review with finding X, agent A's newer review with a CRITICAL finding Y, agent B's review with a SUGGESTION finding Z → the captured prompt has Y before Z and no X.
  - AC-18 (F3), exact fixture: 5 direct attachments counted 3/2/1/1/1 (one shared), plus one skill-only document that is not returned by the attachment port. The 2-count document is unreadable → the 3-count one and the next two by path are read, in that order; the skill-only document is absent. A second case with every document unreadable → `specs:none_attached`.
  - AC-22: `trimmed` stored.
  - AC-24: none / `failed` → `intent:not_computed` / `intent:failed`.
  - AC-25 (F14): `degraded: true, reason: 'index_failed'` → `blast:index_failed`; `caller_limit` set → `blast:caller_limit`.
  - AC-26 (F14): empty attachments → `specs:none_attached`; no clone → `specs:no_clone`.
  - AC-35: resolver throws `NotConfiguredError` → 409, message names the Risk Brief model, 0 calls.
  - AC-36 (F4), three cases — the provider throws an error, the call aborts on its timeout signal, the call throws `StructuredOutputError`. Each asserts `UpstreamError` with code `brief_failed` and status 502, the captured request with `maxRetries: 0`, `timeoutMs: 60000` and a `signal`, no `store.save`, and the previous brief still returned by `get`.
  - AC-37: one `brief: generated` line with every key.
  - AC-38: the body sentinel is absent from every logged object.
  - AC-40: oversized input → POST succeeds with one call, and the captured messages measure ≤ 8,000 with the same tokenizer.
- `server/test/brief.it.test.ts` — Postgres, `buildApp` with `MockLLMProvider('openai')` and `MockLLMProvider('anthropic')` (fixture `PrBriefGeneration`) and a GitHub mock.
  - AC-1: empty table → `{ brief: null, stale: false }`; a row with the old shape `{ intent, blast, risks, history }` → 200, `brief: null`, `stale: false`, 0 LLM and 0 GitHub calls (F7).
  - AC-2: a seeded row returned with 0 LLM and 0 GitHub calls.
  - AC-4: unknown id → 404 on GET and POST.
  - AC-7 (F13): POST with the workspace setting `feature_models.risk_brief = { provider: 'anthropic', model: 'claude-test' }` → the anthropic mock received `model: 'claude-test'` and the openai mock nothing; POST with no override → the openai mock received `model: 'gpt-4.1'`.
  - AC-34: GET and POST bodies parse `BriefResponse`.
- `server/test/brief-sources.it.test.ts` — `enabledContextAttachments` excludes a disabled agent and another repo. Covers server AC-18.
- `server/test/brief-seed.it.test.ts` — AC-39 (F8): seed → one row for #483, GET `stale: false`, every focus line inside `newSideRanges` of its #483 file. Then replace the row with a different valid `PrBrief`, call `seedDemoBrief` (or the full seed) again → the row still equals that brief, and there is still one row.
- `PBC/PrBriefCard.test.tsx` — `renderWithProviders` + `mockApi`:
  - GET null → empty state + Generate; one POST; pending → disabled + label; refresh → dimmed old summary; ready → sections; risks and focus as buttons with names; empty lists; missing notes; stale note.
  - 502 → reason + Retry + old summary + no extra toast; 409 → link `href="/settings/models"`.
  - AC-28 (F12): `<img src=x>` and `**bold**` in the summary, a risk title, a focus reason and a focus path are shown literally, with no `img` or `strong` element.
  - Covers client AC-2 to AC-4, AC-6 to AC-12, AC-18, AC-20 to AC-24, AC-28 to AC-30.
- `PBC/helpers.test.ts` (T4 only) — `parseRiskRef` (including `weird:x`), `missingNotes` (known, partial, a `blast_symbols` trim, unknown → generic), `briefErrorKind`. Covers client AC-8, AC-12, AC-18.
- `PBC/helpers.p3.test.ts` (T5 only, F11) — `newestVerdictReview`. Covers client AC-25.
- `OT/OverviewTab.test.tsx` — brief heading before both card headings; chips hidden with a brief; focus click calls `onOpenFile('src/a.ts', 12)`. Covers client AC-1, AC-13, AC-14.
- `OT/OverviewTab.p3.test.tsx` (F9) — a risk citing a blast-only file: the toast "File not in this PR's diff" shows and `onOpenFile` (the router path) is not called. Covers client AC-19.
- `IntentCard.test.tsx` (added cases) — `hideRiskAreas` hides the chips, and without it they show. Covers client AC-13.
- `[number]/helpers.test.ts` (added cases) — `diffDeepLinkQuery`, `readDiffFocus`. Covers client AC-14.
- `DiffTab.test.tsx` (added cases) — `focus` on a docs-group file → that file's card expanded. Covers client AC-15.
- `diff-viewer/helpers.test.ts` (added cases) — `focusLineKey` rendered vs not. Covers client AC-16.
- `FileCard.test.tsx` (new, F10) — `focusLine` rendered → `scrollIntoView` called on that line's element, not the header, and the marker label is present (AC-16); `focusLine` outside the hunks → called on the header (AC-17).
- `PBC/PrBriefCard.p3.test.tsx` — skeleton; verdict banner (newer review, no review summary); `aria-expanded`; `SEV` colour and kind icon. AC-28 (F12): a risk explanation with `<img src=x>` / `**bold**`, risk expanded, shown literally. Covers client AC-5, AC-25 to AC-28.
- `e2e/specs/09-pr-brief.flow.json` — seeded #483: brief visible, visible after reload, focus click → `tab=diff`, file shown, marker found (and visible if the tool can check). Covers client AC-15, AC-16, AC-20.
- e2e flows a label or route change may break: 02 and 05 (PR #482 detail and Files changed). The Overview gains a block and Files changed gains optional params; neither flow asserts on the Overview content. Run all flows once.

## Execution

Run with `/run-plan docs/plans/m5-pr-brief.md`.

- multi-agent:
  0. C0 docs commit (main session; before any feature code).
  1. test-writer tdd: T1 (contracts) → then in parallel T2 + T3 (server), T4 (client), T5 (client-p3; files disjoint from T4), T6 (e2e).
  2. implementer S1 (lane contracts) alone.
  3. Lanes in parallel, same working tree (no shared files):
     - server: S2 → S3 → S4 → S5 → S6 → S7
     - client: S8 → S9 → S10 → S11 → S12
  4. client-p3: S13, after the client lane (it edits `PrBriefCard`, `OverviewTab`, `page.tsx`). It is part of the run. Only the user may skip it, explicitly; then client AC-5, AC-19, AC-25, AC-26, AC-27 and AC-28's explanation case are reported open.
  5. Main session: server `it` lane and `./scripts/e2e.sh`.
  6. plan-verifier → fixes → architecture-reviewer + security-reviewer (new module, contract, LLM call, untrusted input) → doc-writer → commits C1–C7 → plan-verifier matrix.
- single-agent: not chosen.

## Verification (whole change)

Run once by the plan-verifier, not by the implementer. reviewer-core is included because it type-checks against the
server's shared copy.
- contracts: `scripts/check.sh contracts`
- server: `scripts/check.sh server` · `scripts/check.sh server it -- test/brief.it.test.ts test/brief-sources.it.test.ts test/brief-seed.it.test.ts` (needs Docker — main session) · onion greps from `onion-architecture` "What the checker cannot see" print nothing new · `git diff --stat -- server/src/db/migrations` is empty
- client: `scripts/check.sh client` · the six `frontend-architecture` greps add no line · `cd client && pnpm build` (main session; not while `pnpm dev` is up)
- reviewer-core: `scripts/check.sh reviewer-core typecheck`
- e2e flows that may break: 02, 05; new 09 — `./scripts/e2e.sh` (main session)

## Risks and open questions

- Tokenizer calls:
  - **AC-41 per-value token caps**: about 45 core values (title, intent, 16 scope items, 5 risk labels, 15 paths, 5 issue labels, blast summary, description). Each costs one `count` call when within its cap, the usual case for English, code and paths. Only a dense value (CJK, emoji) needs a binary search, about 10 calls over at most a few hundred characters. Worst case is about 450 short counts, which is negligible next to the 60 s model call.
  - **Budget fitting**: one full-prompt measure after each cut step, then one per dropped file (AC-40 step 7) and one per symbol reduction (step 8). With 300 files and 600 symbols that could be several hundred `promptTokens` calls over a ≤ 8k-token text.
  - If T2's timing shows the budget fitting is slow, steps 7 and 8 shrink by halving (binary search). The final measure is still taken on the sent messages, and the spec's "fewest changed lines first" order is kept.
- Risk `explanation` has no length clamp in AC-33. It is bounded only by the 2,000 output tokens. The plan adds none, because that would be a spec change.
- A workspace with only an OpenRouter key gets 409 until a `risk_brief` model is chosen (server spec code fact). This is expected.
- `AbortSignal.timeout` aborts the SDK request; the adapters surface it as an SDK abort error, which the service maps to 502 `brief_failed` like any other failure.
- The in-flight map is per process. Two API processes could each generate once, which is acceptable for a local-first app.
- The ten mirrored caps in `brief/constants.ts` duplicate values owned by intent and repo-intel (gap #18). Ring 0 cannot import them, so `server/test/brief-caps.test.ts` is the only link: a change to an intent or repo-intel cap fails that test until the mirror is updated. The token caps follow automatically, because they are derived from the character caps.
- If the tokenizer's BPE fails to load, `TiktokenTokenizer` falls back to `ceil(chars / 4)`, and the ≤ 8,000 guarantee then holds only for that estimate. This is existing behaviour of the shared adapter, out of this plan's scope; the tests run with the real encoder.

## Out of scope

- Spec changes (spec-creator).
- Architecture and security review (separate agents, after the plan-verifier).
- Prior PRs / `PrHistory` in the brief; an MCP tool; streaming; auto-generation on PR open, sync or review; invalidation on intent, review or index change at the same SHA.
- Docs (`server/README.md` API map, client README route notes) — `doc-writer`.
- `INSIGHTS.md` entries — the main session records them at the end of `/run-plan`.
