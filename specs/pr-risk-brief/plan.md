# Plan: PR Why + Risk Brief — grounded summary, risk areas and review focus
Plan for: pr-risk-brief
Spec: specs/pr-risk-brief/spec.md
Created: 2026-12-09
Status: approved
Mode: standard
Execution: single-agent — (a) two independent tracks with disjoint file sets: HELD (backend `server/` + contracts; ui `client/`); (b) more than 6 tasks: HELD (22); (c) wall-clock matters more than tokens: NOT HELD (the run brief requires a SEQUENTIAL single-active-agent run, Phase A fully before Phase B). Not all three hold → single-agent: one ordered list, one active implementer at a time. Waves are still labelled so the gates (RED, per-wave G5) have fixed points.
Arch plan review: required — new server module `brief` with a `domain/` layer, a migration on `pr_brief`, additive contracts in both `vendor/shared` copies (`brief.ts`, `adapters.ts`), changes to both LLM adapters, a shared pure helper move out of `onboarding`, security-critical globs (`server/src/modules/**/repository*`, `server/src/db/migrations/**`, `*/src/vendor/shared/**`), untrusted-content prompt building, secret redaction, and two packages (`server`, `client`).

## Goal
Phase A (server + contracts, AC-1..AC-44): a `brief` module that collects deterministic, provenance-tagged facts (never patch lines), makes exactly one provider HTTP request per attempt within an estimated 8,000-token input budget, grounds every ref and line against the facts, and stores one brief per PR with an async claim/lease/CAS lifecycle, stale marking and degraded output. Phase B (client, AC-45..AC-67): the PR Brief, Risk areas and Review focus blocks on the Overview tab with every lifecycle state, and a validated `file`/`line`/`sha` deep link into Files changed.

## Non-goals
- Everything in the spec's Non-goals, including the deferred P3 list (Q-10): no MCP tool, no export, no auto-generation, no intent derivation, no GitHub/clone reads except the AC-9 path discovery, no history, no in-app viewer for files outside the diff.
- Legacy `PrBrief`/`Risk` exports and `client/messages/en/brief.json` stay untouched (Q-9).
- `reviewer-core` logic is not changed (it only re-typechecks against the server contract copy).
- No e2e flow is written by this plan (Follow-ups); AC-65 gets a unit-level proxy (see Requirements review R1).

## Requirements review
Every AC 1..67 has an id, a priority and a row in the spec's Verification table. Gaps below carry a labelled default; none edits the spec.
- R1 — AC-65 is verified at level e2e, but plan rules put e2e flows into Follow-ups — spec Verification AC-65 — default: a locked client test proves the precondition (ref activation uses `router.push`, never `replace`, so a history entry exists); the browser Back flow is a Follow-up e2e.
- R2 — AC-38 requires `400` for a non-UUID `:id`, but the global Zod handler answers `422` for any params validation failure (`server/src/app.ts:138-146`; `server/INSIGHTS.md` › "A min(1) on a body path makes Zod answer 422 before the service can answer 400") — default: brief routes use a loose module-local params schema (`id: string, max 64`) and the service throws an `AppError` 400 `invalid_pr_id` (D7).
- R3 — AC-16 types the model `kind` as `IntentRiskKind`, while AC-17 says "an unknown `kind` becomes `other`"; with the strict enum an unknown value fails `BriefLlmOutput` validation before grounding, so the AC-17 bullet is unreachable — decision (D10, orchestrator-verified): strict enum; an unknown `kind` ends the attempt as `failed`/`llm_schema` with the AC-23 degraded brief (AC-31, no re-prompt); grounding contains NO kind-mapping code (its input type is already the closed enum), and no test asserts an unknown→`other` mapping. The AC-17 bullet is listed under Open questions as a spec tension for a future spec revision; the spec is not edited.
- R4 — `contracts/intent.ts` imports `Intent` from `contracts/brief.ts` (`intent.ts:2`), so `brief.ts` cannot import `IntentRiskKind` without an ESM cycle — default: NEW `BriefRiskKind` in `brief.ts` with the same eight values, plus a contract test asserting equal options (D2).
- R5 — AC-9 needs a path-only document listing; `ProjectContextService.discoverFor` is private and `listDocuments` reads every document (`project-context/service.ts:46-61,281-287`) — default: additive public `listDocumentPaths` (directory discovery, no `readText`); not cloned or discovery failure → `project_context` `skipped`/`empty` (D8).
- R6 — AC-28 responds `202 { generation_id, status }`, but AC-37 lists no export for that body — default: NEW `BriefGenerateAccepted` (additive, D9).
- R7 — AC-37 does not enumerate the fields of `PrRiskBrief`/`BriefRisk`/`BriefFocusItem` — default: shapes in §Interfaces, derived from AC-17..AC-23, AC-36, AC-51, AC-58.
- R8 — EC-17 allows `findings` to be `used` with 0 items or `skipped` — default: no `kind = review` row at `files_head_sha` → `skipped`/`no_review_for_head`; reviews exist with 0 open findings → `used`.
- R9 — AC-31 (terminal write within 60 s) and AC-13 (outer 45 s timeout) interact with the deterministic phase — decision (D6): one absolute `Deadline` (handler start + 55 s) passed through every phase; LLM window = min(45 s, remaining − `TERMINAL_WRITE_RESERVE_MS`); window under `MIN_LLM_WINDOW_MS` → no request, `llm_timeout` + degraded brief; the terminal CAS is always attempted inside the reserved margin.
- R12 — AC-54 honours `line` only when `sha` equals the PR `head_sha`, but Files changed renders the files of the loaded smart-diff revision (`DiffTab.tsx:45-51`, `smartDiff.head_sha`), which can lag the PR head — decision (orchestrator-verified, an additional necessary condition, so still within AC-54's "only if"): `line` is honoured only when `sha` is well-formed, equals `PrMeta.head_sha` AND equals the loaded diff revision `smartDiff.head_sha`; otherwise file-level + `brief.nav.lineStale`. While the smart diff is still loading, the deep link waits (no scroll); a smart-diff error → file-level.
- R13 — AC-32 defines trimming and "`brief_too_large` + the AC-23 degraded brief" but not what happens if the degraded brief itself still exceeds 65,536 bytes — decision (D16): the degraded brief runs through the same deterministic `fitStorageLimit` steps (counted in `coverage.trimmed`, so never silent); if it is still over the limit, the attempt ends `failed`/`brief_too_large` with the attempt group only (no brief group; a previous brief stays untouched per AC-32).
- R10 — AC-26 item 7 (model choice) vs AC-15 (fallback provider stored) — default: the fingerprint uses the `resolveFeatureModel` choice (pre-fallback), so a fallback alone never marks a brief stale.
- R11 — NFR-1 is an integration benchmark but `red_check.py` only accepts `AC-n` tags (root `INSIGHTS.md` › "red_check accepts only AC-n tags") — default: the benchmark is an unlocked test owned by T14.

## Decisions (standard)
| # | Topic | Options | Recommended | Trade-offs & risks | Source |
|---|---|---|---|---|---|
| D1 | Shared redaction + untrusted helpers (invariant 3) | (a) `server/src/platform/`; (b) `server/src/modules/_shared/redact.ts` + `_shared/untrusted.ts`; old onboarding files re-export | **(b)** | `platform/` must hold no business logic (onion §2). Onboarding locked tests import `onboarding/domain/redact.js` and `onboarding/domain/prompt.js` (`server/test/onboarding-redact.test.ts:2`, `onboarding-prompt.test.ts:4-5`), so those files keep their exports as re-exports: zero behaviour change, zero locked-test edits. `_shared/redact.ts` and `_shared/untrusted.ts` are pure shared-kernel files: no `node:*`, `zod`, `fastify`, `drizzle-orm`, `db/*` or module imports (enforced by T4.A5). | spec invariant 3, Q-11; `onion-architecture` §2-4 |
| D2 | `BriefRisk.kind` type | (a) import `IntentRiskKind` into `brief.ts`; (b) move `IntentRiskKind` into `brief.ts`; (c) NEW `BriefRiskKind` with identical values | **(c)** | (a) is an ESM cycle (TDZ at load); (b) moves an existing export. (c) is additive; drift is caught by the locked contract test (`options` equal). The LLM schema (server-only) imports `IntentRiskKind` directly. | R4 |
| D3 | What `pr_brief.json` holds | (a) content only, metadata in columns; (b) the full `PrRiskBrief` (incl. metadata), columns duplicate it for SQL | **(b)** | AC-27 parses `json` as `PrRiskBrief`. `generated_at` is taken once from the app clock and written to both places in one statement; leases use only the DB clock. | AC-27, AC-32 |
| D4 | Lifecycle SQL | (a) copy onboarding (no lease in `markRunning`/`finish`); (b) every CAS keyed by (`pr_id`, `generation_id`, expected status) AND the live-lease predicate | **(b)** | AC-30 requires the lease in every transition; onboarding's `markRunning`/`finish` lack it (`onboarding/repository.ts:136-181`). Claim uses `INSERT … ON CONFLICT (pr_id) DO UPDATE … setWhere NOT leaseActive`. | AC-28..AC-30; `server/INSIGHTS.md` › "Drizzle: decode `now()` with mapWith; setWhere reads the existing row" |
| D5 | AC-32 brief-group write rule | (a) read then decide; (b) `CASE WHEN <writeBrief> THEN new ELSE old END` per brief column inside the terminal CAS, `writeBrief = llmOk OR json IS NULL OR schema_version IS NULL OR json->'coverage'->>'llm' = 'failed'` | **(b)** | Atomic, no read-then-write (invariant 5); `revision_changed` passes no brief group at all. | onboarding D5 (`repository.ts:159-174`) |
| D6 | Handler deadline | (a) fixed 45 s LLM timeout; (b) one absolute `Deadline` object created at handler start (`HANDLER_DEADLINE_MS = 55000`, AC-31) and passed to fact collection, model resolution, the LLM call, grounding/assembly and the terminal CAS | **(b)** | Each phase checks `deadline.remainingMs(clock.now())` before starting; fact collection and model resolution run under `withTimeout(remaining − reserve − MIN_LLM_WINDOW_MS)` (timeout → `failed`/`internal`, attempt group only, no facts → no degraded brief); LLM window = min(`LLM_TIMEOUT_MS`, remaining − `TERMINAL_WRITE_RESERVE_MS`), below `MIN_LLM_WINDOW_MS` → no request, `llm_timeout` + degraded; grounding/assembly are pure and never skipped; the terminal CAS is always attempted with the reserved margin (2 s) left, so it lands < 60 s and inside the 90 s running lease. `call.catch(() => undefined)` before the race (late rejection must not crash). | R9; root `INSIGHTS.md` › "Plan once, deadline once: pass one absolute deadline through every phase"; `onboarding/generate.ts:294-316` |
| D7 | Non-UUID `:id` | (a) `IdParams` (→ 422); (b) loose params + service 400 | **(b)** | Spec status code belongs to the service layer. | R2 |
| D8 | AC-9 path discovery | (a) drop AC-9 (P2); (b) additive `ProjectContextService.listDocumentPaths(ws, repoId): Promise<string[]>` reusing the private discovery, no `readText` | **(b)** | One additive method in another module; the brief reaches it only through a `DocPathLister` port wired in `wiring.ts`. | R5 |
| D9 | POST 202 body | (a) untyped; (b) NEW `BriefGenerateAccepted { generation_id, status }` | **(b)** | Response schema stays a Zod contract (server AGENTS conventions). | R6 |
| D10 | LLM output `kind` | (a) `z.string()` + map unknown → `other`; (b) strict `IntentRiskKind` enum; (c) enum with `.catch('other')` | **(b)** | Spec-literal AC-16; an unknown value fails validation → `failed`/`llm_schema` + degraded brief (no re-prompt). Grounding has no kind-mapping branch (no dead code). (c) would satisfy the AC-17 bullet literally but was not chosen by the orchestrator; it stays the fallback if the user rules for AC-17 at approval. | R3 |
| D11 | System prompt source | (a) `server/src/prompts/brief.system.md` + `loadPromptTemplate`; (b) `BRIEF_SYSTEM_PROMPT` constant in `domain/prompt.ts` | **(b)** | AC-16 asserts fixed claim-rule sentences in a unit test; a pure constant needs no fs and its version is `BRIEF_PROMPT_VERSION` (fingerprint item 8). | AC-16, AC-26 |
| D12 | Cross-module reads | (a) brief service imports other modules; (b) ports in `brief/ports.ts`, implemented in `brief/wiring.ts` (module composition root): blast via `BlastService`, model via `resolveFeatureModel`/`pickAvailableLLM`, doc paths via `container.projectContext`; PR/files/intent/findings/brief rows read by `BriefRepository` | **(b)** | Service and domain import no other module (onion §3, §10); only `wiring.ts`/`routes.ts` do (precedent `onboarding/routes.ts:9`). | `server/INSIGHTS.md` › "Put `createXService(container)` in routes.ts or wiring.ts, not service.ts" |
| D13 | Diff deep-link anchors | (a) DOM ids built from paths; (b) `data-file-path` on the FileCard header (+ `tabIndex=-1`), `data-new-line` on CodeLine rows, NEW optional `FileAnnotations.lineCurrent` slot → `aria-current="location"`; DiffViewer gains optional controlled `fileOpen`/`onFileOpenChange` | **(b)** | No selector escaping of untrusted paths (lookup compares `getAttribute`), commenting untouched (invariant 7), no new `vendor/ui` component. | AC-54, invariant 7 |
| D14 | Client error surfacing | (a) global toasts; (b) `useGeneratePrBrief` and `usePrBrief` set `meta: { inlineError: true }`; the card toasts 429/503 itself and shows ErrorState for GET | **(b)** | Avoids double toasts (`client/src/lib/providers.tsx:35-49`). | `client/INSIGHTS.md` › "Don't toast mutation errors in components" |
| D15 | Fingerprint computation (AC-26) | (a) runner and service each hash on their own; (b) one pure `computeBriefFingerprint(input, sha256)` in `brief/domain/lifecycle.ts`, the `Sha256` port implemented once in `wiring.ts` (`node:crypto`), used by BOTH the runner (stored `input_fingerprint`) and `getState` (current fingerprint) | **(b)** | One canonicalisation + one hash means a fresh brief can never read as `inputs_changed` by drift between two implementations; the domain stays free of `node:*`. Both call sites build `FingerprintInput` from the same repository reads (`getPr*`, `getFindingsForHead` statuses, `getStoredIntent`, blast `index_sha`, `ModelResolver.choose`). | AC-26, R10 |
| D16 | Degraded brief over the 64 KiB limit | (a) store it anyway; (b) same deterministic `fitStorageLimit` steps on the degraded brief, then `failed`/`brief_too_large` with the attempt group only | **(b)** | Never stores an over-limit row, never truncates silently (`coverage.trimmed` counts every step); the terminal error code is fixed. Practically unreachable under the NFR-3 caps but defined and unit-tested. | AC-32, NFR-3, R13 |

## Review decisions
Orchestrator-verified review findings that are REJECTED (the plan keeps the spec's behaviour):
- "AC-9 path-only is insufficient; send bounded, redacted document content" — rejected: the assignment only asks to reuse Project Context and define behaviour when specs are unavailable; the approved spec (AC-9 and its incidental question) deliberately chose path-only, and reading content would need a spec change plus clone reads that conflict with AC-1. `listDocumentPaths` stays path-only (D8).
- "The boot reaper must reap only expired leases" — rejected: AC-29, EC-3 and EC-46 and `server/src/app.ts:80-81` document one API instance per DB, and a stale owner's later write is discarded safely by the lease/`generation_id` CAS (AC-30). The boot reaper marks every `queued|running` row `interrupted` as specified (T12 step 8, T14 step 5).

## Global constraints
- Contracts: two byte-identical copies (`server/src/vendor/shared`, `client/src/vendor/shared`), `scripts/check-contracts.sh`; changed only in T1 (Wave 0). Zod 3 API; explicit `.nullable()`, every field required, no `.default()`.
- Commands run from inside the package dir (pnpm: `server`, `client`; npm: `reviewer-core`, `mcp`). Server unit lane `pnpm exec vitest run --exclude '**/*.it.test.ts'`; integration lane `pnpm exec vitest run .it.test` (Docker). Client `pnpm test`, `pnpm typecheck`.
- Migration only via `pnpm db:generate` (T2); additive nullable columns, `json` → nullable, no drop/rename/backfill, never edit `0000`-`0016`. Migrations are NOT applied on boot: `pnpm db:migrate` is a mandatory step of the runtime verification gates.
- Verification reuse: each task's Verify runs only its package's typecheck and its own test files; the per-wave G5 runs `verify.py` only for packages with changed files in that wave (server-only waves never run the client suite and vice versa; `reviewer-core`/`mcp` typecheck only when T1 changed a contract). Runner results stored for a file set whose sha256 did not change since the last PASS are reused, not re-run; the full server integration lane runs once at Gate A and the full client suite once at the Final gate — no redundant full runs between them.
- Every lifecycle write is one conditional SQL statement in `BriefRepository` with the DB clock and the lease predicate (D4); the only lifecycle read is the AC-30 ownership/revision check.
- Brief domain (`server/src/modules/brief/domain/*`) imports no `zod` runtime, `drizzle-orm`, `fastify`, `db/*`, `node:*`, SDK, or another module; the service imports no `platform/container`, no repository class and no other module.
- No patch line content ever enters facts, prompts, logs or storage; logs carry only the AC-43 fields; error codes are fixed strings.
- Server tests mock every provider (openai, anthropic, openrouter) through `ContainerOverrides` / `adapters/mocks.ts` or a local `LLMProvider` fake — never real keys (EC-37, `server/INSIGHTS.md` › "Review integration tests reach real providers through server/.env…").
- Client: `import type` only from `@devdigest/shared`; data only via `client/src/lib/hooks/brief.ts` + `keys.ts`; strings only under `prReview.overview.brief.*` in `client/messages/en/prReview.json`; CSS variables only; `fireEvent` (no user-event); `@/` alias; no new `vendor/ui` component.
- Reuse (read, not re-implemented): `buildSmartDiff` (`@devdigest/reviewer-core`, as in `smart-diff/service.ts:17-20`), the open-finding semantics of `smart-diff/repository.ts:13-18,47-72`, `BlastService.get` (`blast/service.ts:13-24`), `resolveFeatureModel`/`pickAvailableLLM` (`settings/feature-models.ts:68-91`), `container.tokenizer`, `container.jobs`, `toJsonSchema` via `server/src/platform/structured.ts`, `estimateCost` (`adapters/llm/pricing.ts:37`), `withTimeout`/`TimeoutError`/`withRetry` (`platform/resilience.ts`), `AppError`/`NotFoundError`/`ConfigError` (`platform/errors.ts`), `getContext` (`modules/_shared/context.ts`); client `VerdictBanner`, `RunCostBadge`, `RISK_ICON`, `githubBlobUrl` (`client/src/lib/github-urls.ts:24`), `notify` (`client/src/lib/toast.tsx:34`), `ApiError`, `usePrReviews`, `EmptyState`/`ErrorState`/`Skeleton`/`Badge`/`Button` from `@devdigest/ui`.

## Interfaces (standard)
**Contracts (T1, both copies of `contracts/brief.ts`; existing exports unchanged):**
- `BriefRiskKind` = enum of the 8 `IntentRiskKind` values (D2) — NEW.
- `BriefSourceKind` enum `pr_metadata|diff|intent|blast_radius|findings|linked_issues|description|project_context`; `BriefSourceStatus` `used|missing|stale|degraded|truncated|skipped`; `BriefSourceReason` = the 13 AC-2 codes; `BriefSource { kind, status, reason: BriefSourceReason|null }` — NEW.
- `BriefFileRef { path, start_line: int|null, end_line: int|null, location: diff|outside_diff, sha: string|null }` — NEW.
- `BriefRisk { title, severity: RiskSeverity, kind: BriefRiskKind, basis: finding|inferred|signal, explanation: string|null, refs: BriefFileRef[] (1..3), evidence: string[] (≤5) }`; `BriefFocusItem { ref: BriefFileRef, reason: string|null, basis: model|finding|core_change }` — NEW.
- `BriefErrorCode` = AC-31 set + `interrupted`, `enqueue_failed`; `BriefCoverage { llm: ok|failed, error: BriefErrorCode|null, input_tokens_estimated: int|null, shed: { project_context, description, issues, callers, symbols, files, hunks, findings }, dropped: { risks, focus, text, paths }, adjusted: { severity }, trimmed: { refs, explanations, reasons, focus, risks }, files_without_patch, redactions: { input: record<string,int>, output: record<string,int> } }` — NEW.
- `PrRiskBrief { schema_version: int, head_sha, files_head_sha: string|null, summary: string|null, risks: BriefRisk[] (≤6), review_focus: BriefFocusItem[] (≤8), sources: BriefSource[], coverage: BriefCoverage, generated_at, provider, model, tokens_in: int|null, tokens_out: int|null, cost_usd: number|null }` — NEW.
- `BriefGeneration { generation_id, status: queued|running|succeeded|failed, error: BriefErrorCode|null, requested_at, started_at|null, finished_at|null }`; `BriefStaleReason` `head_changed|inputs_changed`; `PrBriefState { brief: PrRiskBrief|null, latest_generation: BriefGeneration|null, stale, stale_reasons: BriefStaleReason[], pr_head_sha }`; `BriefGenerateAccepted { generation_id, status }` — NEW.
- `StructuredRequest.transportRetries?: number` in both `adapters.ts` copies — NEW (T1), honoured in T5.

**DB (T2):** `pr_brief` (`server/src/db/schema/reviews.ts:69-74`): `json` nullable; brief group `brief_head_sha` text, `generated_at` timestamptz, `provider`, `model` text, `tokens_in`, `tokens_out` integer, `cost_usd` double, `input_fingerprint` text, `schema_version` integer; attempt group `generation_id` uuid, `status` text enum `queued|running|succeeded|failed`, `requested_at`, `started_at`, `finished_at` timestamptz, `error` text, `attempt_provider`, `attempt_model` text, `attempt_tokens_in`, `attempt_tokens_out` integer. All new columns nullable; PK and `ON DELETE CASCADE` unchanged.

**Shared helpers (T3):** `server/src/modules/_shared/redact.ts` — `redactText(text: string): { text: string; counts: RedactionCounts }`, `addCounts(a, b)`, `REDACTED`, `REDACTION_PATTERNS`, entropy constants, `type RedactionCounts = Record<string, number>` (moved verbatim). `server/src/modules/_shared/untrusted.ts` — `neutralizeUntrusted(text)`, `neutralizeLine(text)`, `neutralizePath(path)` (moved verbatim from `onboarding/domain/prompt.ts:24-42`). Onboarding keeps re-exports.

**Server `brief` module `server/src/modules/brief/` (all NEW; T4 writes `constants.ts`, `types.ts`, `ports.ts`, `llm-schema.ts` complete and every function below as a `NOT_IMPLEMENTED` stub):**
- `constants.ts` — `BRIEF_JOB_KIND = 'brief-generate'`, `QUEUED_LEASE_SECONDS = 300`, `RUNNING_LEASE_SECONDS = 90`, `INPUT_TOKEN_BUDGET = 8000`, `TOKEN_SAFETY_MARGIN = 1.15`, `LLM_MAX_TOKENS = 6000`, `LLM_TIMEOUT_MS = 45000`, `HANDLER_DEADLINE_MS = 55000`, `MIN_LLM_WINDOW_MS = 5000`, `TERMINAL_WRITE_RESERVE_MS = 2000`, `BRIEF_JSON_MAX_BYTES = 65536`, `BRIEF_SCHEMA_VERSION = 1`, `BRIEF_PROMPT_VERSION = 'brief-v1'`, NFR-3 caps, AC-21 text caps, `MAX_PATH_LENGTH = 512`, AC-10 path regexes, `DEP_NAME_RE` (AC-10 regex), signal title templates (AC-23).
- `types.ts` — `BriefPrRow` (id, workspaceId, repoId, number, title, author, body, branch, base, headSha, filesHeadSha, additions, deletions, filesCount), `BriefFileRow` (path, additions, deletions, patch), `StoredIntentView` (intent, in_scope, out_of_scope, head_sha, generated_at, issueTitles), `FindingRow`, `FindingStatusRow`, `BriefFacts` (typed fact lists with ids), `HunkFact`, `SignalFact`, `DepFact`, `GroundingContext`, `GroundedBrief`, `ShedCounts`, `TrimCounts`, `FingerprintInput`, `Deadline { readonly atMs: number; remainingMs(nowMs: number): number }`, `BriefRow` (attempt + brief columns, parsed `brief: PrRiskBrief|null`, `leaseActive: boolean`, `dbNow: Date`), `FinishInput`.
- `llm-schema.ts` — `BriefLlmOutput` (AC-16 fields only, `kind: IntentRiskKind`, D10), `BRIEF_SCHEMA_NAME`.
- `ports.ts` — `BriefStore`, `BlastReader { read(workspaceId, repoId, number): Promise<BlastRadius> }`, `DocPathLister { list(workspaceId, repoId): Promise<string[] | null> }`, `ModelResolver { choose(workspaceId): Promise<FeatureModelChoice>; resolve(choice): Promise<{ llm: LLMProvider; provider: string; model: string }> }`, `JobQueue`, `Clock`, `TokenCounter`, `CostEstimator`, `RunLogger`, `Sha256 = (text: string) => string` (hex; implemented once in `wiring.ts`, D15).
- `domain/hunks.ts` — `parseHunkRanges(patch: string | null, fileIndex: number): { hunks: HunkFact[]; valid: boolean }`.
- `domain/facts.ts` — `isExcludedPath(path: string): boolean`; `buildFacts(input: { pr: BriefPrRow; files: BriefFileRow[]; roles: Map<string, SmartDiffRole>; tooBig: boolean; intent: StoredIntentView | null; blast: BlastRadius; findings: FindingRow[] | null; reviewForHead: boolean; docPaths: string[] | null }): { facts: BriefFacts; sources: BriefSource[]; filesWithoutPatch: number; droppedPaths: number; redactionsInput: RedactionCounts }`.
- `domain/signals.ts` — `deriveSignals(input: { files: BriefFacts['files']; blast: BriefFacts['blast']; tooBig: boolean }): SignalFact[]`; `parseDependencyFacts(path: string, patch: string | null, fileIndex: number): DepFact[]`.
- `domain/prompt.ts` — `BRIEF_SYSTEM_PROMPT`, `BRIEF_CLAIM_RULES: readonly string[]` (the 4 AC-16 sentences, contained in the prompt), `BRIEF_INJECTION_GUARD`, `renderFactsMessage(facts: BriefFacts): string`.
- `domain/budget.ts` — `fitToBudget(input: { facts: BriefFacts; schemaJson: string; count: (text: string) => number }): { ok: true; facts: BriefFacts; messages: ChatMessage[]; estimated: number; shed: ShedCounts } | { ok: false; estimated: number; shed: ShedCounts }`.
- `domain/text.ts` — `cleanText(text: string, max: number): string | null`, `inlineCodeTokens(text: string): string[]`.
- `domain/grounding.ts` — `resolveEvidenceRef(id: string, ctx: GroundingContext): BriefFileRef | null`; `groundOutput(output: BriefLlmOutput, ctx: GroundingContext): GroundedBrief`.
- `domain/degraded.ts` — `buildDegradedContent(facts: BriefFacts, ctx: GroundingContext): { risks: BriefRisk[]; review_focus: BriefFocusItem[]; redactionsOutput: RedactionCounts }`.
- `domain/assemble.ts` — `assembleBrief(input: { facts: BriefFacts; sources: BriefSource[]; grounded: GroundedBrief | null; error: BriefErrorCode | null; meta: { headSha: string; filesHeadSha: string | null; generatedAt: string; provider: string; model: string; tokensIn: number | null; tokensOut: number | null; costUsd: number | null }; coverage: Omit<BriefCoverage, 'llm' | 'error' | 'trimmed'> }): PrRiskBrief`; `fitStorageLimit(brief: PrRiskBrief): { brief: PrRiskBrief; trimmed: TrimCounts } | null` (applied to the LLM brief and, on `null`, to the degraded brief; `null` again → attempt-only `brief_too_large`, D16).
- `domain/lifecycle.ts` — `deriveLatestGeneration(row: BriefRow): BriefGeneration | null`; `staleReasons(input: { brief: PrRiskBrief | null; prHeadSha: string; storedFingerprint: string | null; currentFingerprint: string | null }): BriefStaleReason[]`; `canonicalFingerprint(input: FingerprintInput): string`; `computeBriefFingerprint(input: FingerprintInput, sha256: (text: string) => string): string` (= `sha256(canonicalFingerprint(input))`; the ONLY fingerprint entry point, used by the runner and by `BriefService.getState`, D15); `createDeadline(startMs: number, budgetMs: number): Deadline`; `classifyLlmError(err: unknown): 'llm_schema' | 'llm_timeout' | 'llm_error' | 'no_llm_key'`.
- `repository.ts` — `BriefRepository implements BriefStore`: `getPr(workspaceId, prId)`, `getPrForJob(prId)`, `getPrFiles(prId)`, `getStoredIntent(prId)`, `getFindingsForHead(workspaceId, prId, filesHeadSha: string | null): Promise<{ reviewForHead: boolean; open: FindingRow[]; statuses: FindingStatusRow[] }>`, `readRow(prId)`, `claim(prId): Promise<{ generationId: string } | null>`, `markRunning(prId, generationId): Promise<boolean>`, `checkOwnership(prId, generationId): Promise<{ owned: boolean; headSha: string | null; filesHeadSha: string | null }>`, `readHeadSha(prId): Promise<string | null>`, `finish(prId, generationId, input: FinishInput): Promise<boolean>`, `failQueued(prId, generationId): Promise<boolean>`, `reapInterrupted(): Promise<number>`.
- `generate.ts` — `BriefGenerationRunner` with `run(payload: { prId: string; generationId: string }): Promise<void>` (never throws).
- Wave 0 boot rule (T4): `wiring.ts` and `routes.ts` contain no stub bodies — `createBriefService`/`createBriefRunner` construct real class instances whose constructors do no I/O and never throw; only methods/functions throw `NOT_IMPLEMENTED` when called. The app boots, both routes are mounted and `BRIEF_JOB_KIND` is registered, so RED tests fail on an assertion or a 5xx carrying `NOT_IMPLEMENTED`, never on an import, boot or 404 error.
- `service.ts` — `BriefService`: `getState(workspaceId, prId): Promise<PrBriefState>`, `requestGeneration(workspaceId, prId): Promise<BriefGenerateAccepted>`, `reapInterrupted(): Promise<number>`.
- `wiring.ts` — `createBriefService(container: Container): BriefService`, `createBriefRunner(container: Container, log: RunLogger): BriefGenerationRunner`.
- `routes.ts` — `GET /pulls/:id/brief` → `PrBriefState`; `POST /pulls/:id/brief` → `202 BriefGenerateAccepted`, `config.rateLimit { max: 6, timeWindow: '1 minute' }`; registers `BRIEF_JOB_KIND`.
- Additive: `ProjectContextService.listDocumentPaths(ws: string, repoId: string): Promise<string[]>` (T7, Wave 0 before T4).
- Additive: `Container.llmSingleShot(id: 'openai' | 'anthropic' | 'openrouter'): Promise<LLMProvider>` in `server/src/platform/container.ts` (T5; OpenRouter built uncached with SDK `maxRetries: 0`, overrides win; consumed by `wiring.ts` in T14).

**Client:**
- `client/src/lib/hooks/brief.ts` NEW — `BRIEF_POLL_MS = 2000`, `usePrBrief(prId)` (GET, `refetchInterval` 2000 while `queued|running`, `meta.inlineError`), `useGeneratePrBrief(prId)` (POST, `meta.inlineError`, on success writes a `queued` `latest_generation` into the cache and invalidates). Key NEW `queryKeys.prBrief(prId)` in `keys.ts`.
- Components NEW under `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/`: `PrBriefCard` (props `prId`, `prHeadSha`, `repoFullName`, `onNavigateRef`), `RiskAreas` (props `risks`, `repoFullName`, `onNavigateRef`), `ReviewFocus` (props `items`, `repoFullName`, `onNavigateRef`), `BriefRef` (one ref: in-diff button or GitHub link or plain text), `helpers.ts` additions in `OverviewTab/helpers.ts`: `briefDiffHref(repoId, number, ref)`, `formatRef(ref)` (T20), `controlRow(state, mutationPending, queryState)` (the 10-row precedence table, T21; not imported by any locked test, so no T15 stub).
- DiffTab: NEW `DiffTab/useBriefDeepLink.ts` — `useBriefDeepLink({ files, headSha, diffSha, diffLoaded, ui, order })` (`diffSha` = the loaded `smartDiff.head_sha ?? null`, `diffLoaded` = smart diff settled (data or error), R12) returning `{ notice: 'lineStale' | 'lineNotShown' | 'fileNotInDiff' | null; noticeLine: number | null; currentLine: { path: string; line: number } | null; fromBrief: boolean }`; `DiffTab/helpers.ts` gains `parseBriefDeepLink(params: URLSearchParams, paths: ReadonlySet<string>, headSha: string | null, diffSha: string | null): { file: string | null; line: number | null; lineHonoured: boolean; notice: 'lineStale' | 'fileNotInDiff' | null }` (`lineHonoured` only when `sha` matches `^[0-9a-f]{7,40}$` and equals both `headSha` and `diffSha`); `useDiffUiState` gains `openGroup(role)`.
- diff-viewer: `FileAnnotations.lineCurrent?: (ln: Line) => boolean` NEW; `CodeLine` renders `data-new-line` and `aria-current`; `FileCard` header renders `data-file-path` + `tabIndex={-1}`; `DiffViewer` gains optional `fileOpen`/`onFileOpenChange`.
- `IntentCard` gains optional `hideRiskChips?: boolean`; `OverviewTab` gains `prHeadSha` prop (passed by `PrDetailView`).

## Locked acceptance tests (standard)
Written by `test-writer` BEFORE implementation, dry-run against this plan's signatures and `pnpm lint`, then `red_check.py` and `lock_tests.py lock` (sha256). Never in Files owned. Every `it(...)` name starts with the AC id it proves (EC tests as `EC-n (AC-m) …`). Server tests are written in RED-A (after T1-T4); client tests in RED-B (after Gate A and T15).

| Test file (NEW) | Covers (AC ids) | Lane | Needs stubs from |
|---|---|---|---|
| `server/test/brief-contract.test.ts` | AC-37 | unit | T1 |
| `server/test/llm-transport-retries.test.ts` | AC-14 | unit | T1 (`transportRetries` type) |
| `server/test/brief-facts.test.ts` | AC-2, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-44 | unit | T4 (`parseHunkRanges`, `buildFacts`, `isExcludedPath`, `deriveSignals`, `parseDependencyFacts`) |
| `server/test/brief-prompt.test.ts` | AC-11, AC-12, AC-16, AC-39, AC-41 | unit | T4 (`fitToBudget`, `renderFactsMessage`, `BRIEF_SYSTEM_PROMPT`, `BRIEF_CLAIM_RULES`, `BriefLlmOutput`) |
| `server/test/brief-grounding.test.ts` | AC-17, AC-18, AC-19, AC-20, AC-21, AC-22, AC-42 | unit | T4 (`groundOutput`, `resolveEvidenceRef`, `cleanText`) |
| `server/test/brief-degraded.test.ts` | AC-23, AC-42 | unit | T4 (`buildDegradedContent`, `assembleBrief`) |
| `server/test/brief-generate.it.test.ts` | AC-1, AC-3, AC-13, AC-15, AC-31, AC-32, AC-33, AC-36, AC-40, AC-43 | it | T2, T4 (routes registered, job kind) |
| `server/test/brief-lifecycle.it.test.ts` | AC-24, AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-34, AC-35, AC-38 | it | T2, T4 |
| `client/src/test/brief-contract.test.ts` | AC-37 | client | T1 |
| `client/src/test/brief-i18n.test.ts` | AC-64 | client | T15 |
| `client/src/lib/hooks/brief.test.ts` | AC-48, AC-62 | client | T15 (`usePrBrief`, `useGeneratePrBrief`) |
| `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard/PrBriefCard.test.tsx` | AC-46, AC-47, AC-48, AC-49, AC-50, AC-51, AC-58, AC-59, AC-60, AC-61, AC-62, AC-63, AC-67 | client | T15 (`PrBriefCard`) |
| `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/RiskAreas/RiskAreas.test.tsx` | AC-52, AC-57, AC-63, AC-64 | client | T15 (`RiskAreas`) |
| `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/ReviewFocus/ReviewFocus.test.tsx` | AC-53, AC-54, AC-57, AC-63, AC-65 | client | T15 (`ReviewFocus`) |
| `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/OverviewTab.brief.test.tsx` | AC-45, AC-52, AC-61, AC-64 | client | T15 |
| `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.deeplink.test.tsx` | AC-54, AC-55, AC-56, AC-66 | client | T15 (`parseBriefDeepLink`, `useBriefDeepLink`) |

Notes for `test-writer` (facts, not tests): AC-14 mocks the `openai` and `@anthropic-ai/sdk` modules with `vi.mock` and asserts one `create` call whose second argument is `{ maxRetries: 0 }`, and no second argument when `transportRetries` is undefined; there are no existing per-adapter tests (`server/test/adapters.test.ts` covers mocks only). Integration tests inject a local `LLMProvider` fake for all three providers via `ContainerOverrides` (`platform/container.ts`), plus failing (5xx), hanging (>45 s, fake timers or a short `HANDLER_DEADLINE_MS` is NOT available — use a never-resolving promise and assert `llm_timeout` within the window), schema-invalid and call-counting variants; `MockLLMProvider` (`adapters/mocks.ts:61`) records `calls`. Lease ages are simulated by `UPDATE pr_brief SET requested_at/started_at = now() - interval …`. AC-35 needs the rate-limit plugin as in the intent route tests. Client tests mock hooks with `vi.mock("@/lib/hooks/brief")` except `brief.test.ts`; `next/navigation` is mocked as in `PrDetailView.test.tsx:31`.

Required cases (corrections folded in after review):
- AC-17 (grounding): no test feeds an unknown `kind` to `groundOutput` (the input type is the closed enum, D10). The unknown-`kind` case lives in `brief-prompt.test.ts` "AC-16 …" (`BriefLlmOutput.safeParse` rejects it) and in `brief-generate.it.test.ts` "AC-31 …" (fake returns an unknown kind → `failed`/`llm_schema`, degraded brief stored, exactly one provider call).
- AC-26 (`brief-lifecycle.it.test.ts`): after a successful generation with an unchanged DB, `GET` returns `stale: false`, `stale_reasons: []` (proves the runner and `getState` share `computeBriefFingerprint`, D15); then one component change (e.g. a finding status) → `inputs_changed`.
- AC-31 (`brief-generate.it.test.ts`): a hanging fake provider ends `failed`/`llm_timeout` with the terminal write observed before the 60 s bound, and exactly one provider call.
- AC-32 (`brief-generate.it.test.ts`): a failed regeneration over a stored `coverage.llm = ok` brief leaves `json` and `generated_at` byte-identical.
- AC-54 (`DiffTab.deeplink.test.tsx`): in-diff case — `?tab=diff&file=<path>&line=<n>&sha=<head>` with `smartDiff.head_sha = head` opens the group and file, marks the `data-new-line` row with `aria-current="location"` and focuses the header; stale cases — `sha` = PR head but the loaded `smartDiff.head_sha` differs or is null → file header only + `brief.nav.lineStale`, no row marked (R12); malformed or absent `sha` → same.
- AC-54 (`ReviewFocus.test.tsx`): activating a `location: diff` ref calls `onNavigateRef` with `?tab=diff&file=<encoded path>&line=<start_line>&sha=<ref.sha>`, and with `line`/`sha` omitted when `start_line` is null.
- AC-57 (`RiskAreas.test.tsx`, `ReviewFocus.test.tsx`): an `outside_diff` ref with `sha` and `repoFullName` renders a link to `githubBlobUrl(repoFullName, sha, path, line)` with `target="_blank"`, `rel="noopener noreferrer"` and the `brief.outsideDiff` label; with `sha` null or `repoFullName` null it renders plain text with the label and no link.

## Waves (standard; single-agent: execute strictly in this order, one active agent)
| Wave | Tasks | Depends on |
|---|---|---|
| A0 (Wave 0) | T1 contracts → T2 migration → T3 shared helper move → T7 doc-path listing → T4 server stubs | — (T7 before T4 so `wiring.ts`'s `DocPathLister` compiles against the real method) |
| RED-A | `test-writer` writes the 8 server locked tests; dry-run + `pnpm lint`; `red_check.py`; test review by the main session; `lock_tests.py lock` | A0 |
| A1 (Wave 1) | T5 adapters, T6 facts/hunks/signals, T8 prompt + budget, T9 grounding, T11 lifecycle domain, T12 repository (Wave-1 gates use only typecheck, pure locked tests and their own internal tests; route/runner-level locked tests are gated at T13/T14) | RED-A |
| A2 (Wave 2) | T10 degraded + assembly + storage trim | T6, T9 |
| A3 (Wave 3) | T13 generation runner | T5-T12 |
| A4 (Wave 4) | T14 service, routes, wiring, boot reaper | T11-T13 |
| Gate A | G5: `verify.py` (typecheck, unit, integration, contracts, locked) → `acceptance.py` for T1-T14 → `architecture-reviewer` (wave) → runtime verification (T14.A9) | A4 |
| B0 (Wave 0, run after Gate A) | T15 client stubs | T1, Gate A |
| RED-B | `test-writer` writes the 8 client locked tests; dry-run + `pnpm lint`; `red_check.py`; test review; `lock_tests.py lock` | B0 |
| B1 (Wave 5) | T16 hooks + key, T17 strings, T18 diff-viewer anchors | RED-B |
| B2 (Wave 6) | T19 DiffTab deep link, T20 BriefRef + RiskAreas + ReviewFocus | T16-T18 |
| B3 (Wave 7) | T21 PrBriefCard | T16, T17, T20 |
| B4 (Wave 8) | T22 OverviewTab + IntentCard + PrDetailView | T19-T21 |
| Final | G5 for B1-B4 (client only; server results reused from Gate A unless a server file changed) → `acceptance.py` for T15-T22 → `architecture-reviewer` → runtime verification (T22.A8) → docs (`doc-writer`) → `plan-verifier` LAST | B4 |
| Delivery | §Delivery artifacts, then `pr-self-review` before any push (packaging, not a verification step) | Final |

Gate rules: RED must fail for the right reason (assertion or `NOT_IMPLEMENTED`; an import, boot, route-404 or unrelated startup failure is a Wave 0 defect, fixed in T4/T15 before locking); GREEN = each task's targeted Verify, then the wave G5; a locked test that looks wrong stops the implementer with `NEEDS_CONTEXT` (relock only by the user). At most 2 fix rounds per gate.

## Tasks

### T1 — Additive brief contracts and `StructuredRequest.transportRetries` (both copies)
- **Track:** backend · **Wave:** 0 · **Depends on:** —
- **Goal:** Add the §Interfaces contract exports to `contracts/brief.ts` and the optional `transportRetries` to `StructuredRequest`, byte-identical in both copies.
- **Covers:** AC-37, NFR-8
- **Files owned:** modify: `server/src/vendor/shared/contracts/brief.ts`, `client/src/vendor/shared/contracts/brief.ts`, `server/src/vendor/shared/adapters.ts`, `client/src/vendor/shared/adapters.ts`
- **Read-only context:** `server/src/vendor/shared/contracts/brief.ts:1-150`, `server/src/vendor/shared/contracts/intent.ts:1-25`, `server/src/vendor/shared/adapters.ts:51-80`, `server/src/vendor/shared/index.ts:17-29`
- **Steps:** 1. Append the NEW schemas after the existing `PrBrief` (no existing line changes); `BriefRiskKind` lists the 8 values of `IntentRiskKind` in the same order (D2); no import from `intent.ts`. 2. Add `transportRetries?: number` with a doc comment ("adapter `withRetry` retries and SDK per-request `maxRetries`; undefined = provider defaults") to `StructuredRequest`. 3. Copy both files server → client byte-for-byte; run `scripts/check-contracts.sh`. 4. Typecheck `server`, `client`, `mcp` (`npm run typecheck`) and `reviewer-core` (`npm run typecheck`).
- **Insights to read:** `server/INSIGHTS.md` › "Server contract changes are not mirrored into the client copy" — copy in this task; › "Read the zod skill as Zod 3, not v4" — v3 API; root `INSIGHTS.md` › "Do not change a contract's semantics only to silence a non-critical tooling warning" — explicit nulls stay.
- **Skills:** `zod`
- **Risk:** high — contract change in a security-critical glob consumed by four packages.
- **Acceptance:**
  - [T1.A1] cmd: contracts
  - [T1.A2] cmd: typecheck server
  - [T1.A3] cmd: typecheck client
  - [T1.A4] cmd: typecheck mcp
  - [T1.A5] grep: `export const PrBriefState\b` in `client/src/vendor/shared/contracts/brief.ts` expect =1
  - [T1.A6] grep: `transportRetries\?: number` in `server/src/vendor/shared/adapters.ts` expect =1
  - [T1.A7] grep: `from '\./intent` in `server/src/vendor/shared/contracts/brief.ts` expect 0
- **Verify (local, targeted):** `scripts/check-contracts.sh`; `pnpm typecheck` in `server`, `client`; `npm run typecheck` in `mcp`, `reviewer-core`.

### T2 — Migration: additive columns on `pr_brief`
- **Track:** backend · **Wave:** 0 · **Depends on:** T1
- **Goal:** Make `pr_brief.json` nullable and add the brief and attempt groups as nullable columns.
- **Covers:** — (enables the lifecycle; NFR-8)
- **Files owned:** modify: `server/src/db/schema/reviews.ts`, `server/src/db/migrations/meta/_journal.json` (plus the next numbered SQL file and its meta snapshot, both produced by drizzle-kit, never hand-written)
- **Read-only context:** `server/src/db/schema/reviews.ts:1-74`, `server/src/db/schema.ts:33,64`, `server/src/db/migrations/0016_graceful_sersi.sql`
- **Steps:** 1. In `prBrief` drop `.notNull()` from `json`; add the §Interfaces (DB) columns, `status` as a text enum `queued|running|succeeded|failed` (no CHECK needed), timestamps with time zone, `generation_id` uuid. Keep PK and FK cascade. 2. Run `pnpm db:generate` once; review the SQL: only `ALTER TABLE "pr_brief"` statements (DROP NOT NULL, ADD COLUMN); no drop, rename, default or backfill. 3. Do not apply it to the dev DB here (that is Gate A's runtime step); test containers apply all migrations. 4. Rollback note (recorded in the PR description, no down-migration written): the migration is forward-only; a manual rollback must first delete `pr_brief` rows with `json IS NULL` (attempt-only rows) before restoring `json` NOT NULL, then drop the added columns.
- **Insights to read:** `server/INSIGHTS.md` › "A new value in a Drizzle text enum needs no migration"; › "\"Failed query\" toast on a new route = dev DB missed a migration, and 5xx leaked SQL" — `db:migrate` before any live check.
- **Skills:** `postgresql-table-design`
- **Risk:** high — migration in a security-critical glob.
- **Acceptance:**
  - [T2.A1] cmd: typecheck server
  - [T2.A2] grep: `attempt_tokens_out` in `server/src/db/schema/reviews.ts` expect =1
  - [T2.A3] grep: `DROP COLUMN|DROP TABLE|RENAME` in `server/src/db/migrations/0017_*.sql` expect 0
  - [T2.A4] semantic: the new migration contains only `ALTER TABLE "pr_brief"` statements that drop NOT NULL on `json` and add nullable columns; `pnpm db:generate` run a second time reports no changes (risk: high)
- **Verify (local, targeted):** `pnpm db:generate` (no diff on rerun); `pnpm typecheck` in `server`; read the generated SQL.

### T3 — Move redaction and `<untrusted>` neutralisation to `modules/_shared/`
- **Track:** backend · **Wave:** 0 · **Depends on:** —
- **Goal:** Make the helpers shared without any behaviour change for onboarding (D1).
- **Covers:** — (spec invariant 3, Q-11)
- **Files owned:** create: `server/src/modules/_shared/redact.ts`, `server/src/modules/_shared/untrusted.ts` · modify: `server/src/modules/onboarding/domain/redact.ts`, `server/src/modules/onboarding/constants.ts`, `server/src/modules/onboarding/domain/prompt.ts`, `server/src/modules/onboarding/types.ts`
- **Read-only context:** `server/src/modules/onboarding/domain/redact.ts:1-66`, `server/src/modules/onboarding/constants.ts:78-114`, `server/src/modules/onboarding/domain/prompt.ts:24-52`, `server/test/onboarding-redact.test.ts:1-5`, `server/test/onboarding-prompt.test.ts:1-10`
- **Steps:** 1. Move `redactText`, `addCounts`, `bitsPerChar`, the redaction constants/pattern table and `RedactionCounts` verbatim into `_shared/redact.ts`; move `neutralizeUntrusted` + the line/path variants (exported) into `_shared/untrusted.ts`. 2. Onboarding `domain/redact.ts` becomes `export { redactText, addCounts } from '../../_shared/redact.js'`; `constants.ts` re-exports the moved constants; `types.ts` re-exports `RedactionCounts`; `domain/prompt.ts` imports the neutralisers and re-exports `neutralizeUntrusted`; `untrustedBlock` stays in onboarding. 3. No onboarding test is edited.
- **Insights to read:** —
- **Skills:** `onion-architecture`, `security`
- **Risk:** high — secret redaction used by a shipped feature; behaviour must be identical.
- **Acceptance:**
  - [T3.A1] cmd: typecheck server
  - [T3.A2] cmd: unit server
  - [T3.A3] file: `server/src/modules/_shared/redact.ts` exists
  - [T3.A4] grep: `REDACTION_PATTERNS: readonly` in `server/src/modules/onboarding/constants.ts` expect 0
  - [T3.A5] semantic: `git diff` shows the moved bodies unchanged and no file under `server/test/onboarding-*` modified; all onboarding unit tests pass (risk: high)
- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run test/onboarding-redact.test.ts test/onboarding-redact-internal.test.ts test/onboarding-prompt.test.ts` in `server`.

### T4 — Brief module stubs, types, constants, ports and LLM schema
- **Track:** backend · **Wave:** 0 · **Depends on:** T1, T2, T3, T7
- **Goal:** Create every §Interfaces server symbol with its exact signature (`throw new Error('NOT_IMPLEMENTED')` bodies), complete `constants.ts`/`types.ts`/`ports.ts`/`llm-schema.ts`, and register the module so the app boots with both routes mounted and the job kind registered; stubs throw only when called (§Interfaces "Wave 0 boot rule").
- **Covers:** —
- **Files owned:** create: `server/src/modules/brief/constants.ts`, `server/src/modules/brief/types.ts`, `server/src/modules/brief/ports.ts`, `server/src/modules/brief/llm-schema.ts`, `server/src/modules/brief/domain/hunks.ts`, `server/src/modules/brief/domain/facts.ts`, `server/src/modules/brief/domain/signals.ts`, `server/src/modules/brief/domain/prompt.ts`, `server/src/modules/brief/domain/budget.ts`, `server/src/modules/brief/domain/text.ts`, `server/src/modules/brief/domain/grounding.ts`, `server/src/modules/brief/domain/degraded.ts`, `server/src/modules/brief/domain/assemble.ts`, `server/src/modules/brief/domain/lifecycle.ts`, `server/src/modules/brief/repository.ts`, `server/src/modules/brief/generate.ts`, `server/src/modules/brief/service.ts`, `server/src/modules/brief/wiring.ts`, `server/src/modules/brief/routes.ts` · modify: `server/src/modules/index.ts`
- **Read-only context:** `server/src/modules/onboarding/ports.ts:1-82`, `server/src/modules/onboarding/routes.ts:1-67`, `server/src/modules/onboarding/wiring.ts:1-12`, `server/src/modules/index.ts:1-47`
- **Steps:** 1. Write `constants.ts`, `types.ts`, `ports.ts`, `llm-schema.ts` complete with §Interfaces values. 2. Stub every domain function and every `BriefRepository`/`BriefService`/`BriefGenerationRunner` method; classes have real, side-effect-free constructors. `wiring.ts` is NOT a stub: `createBriefService`/`createBriefRunner` construct the instances from the container (no I/O, no throw); the `Sha256` port is wired here once (`node:crypto` sha256, hex) and passed to both the service and the runner (D15). `routes.ts` declares both routes with their schemas (D7 loose params, `202` response `BriefGenerateAccepted`, rate limit) whose handlers call the stub service, and registers `BRIEF_JOB_KIND` with a handler that calls `runner.run` only when a job executes. Nothing is called at import or plugin registration time. 3. Register `brief` in `modules/index.ts` (one import, one entry). 4. Typecheck, then one boot smoke through the existing test harness (`buildApp` in a throwaway local check, not committed): `GET /pulls/<uuid>/brief` reaches the handler (5xx with masked message, not 404) and the existing onboarding/intent route tests are unaffected.
- **Insights to read:** `server/INSIGHTS.md` › "Put `createXService(container)` in routes.ts or wiring.ts, not service.ts" — factories live in `wiring.ts`.
- **Skills:** `onion-architecture`, `zod`
- **Risk:** normal — stubs only.
- **Acceptance:**
  - [T4.A1] cmd: typecheck server
  - [T4.A2] file: `server/src/modules/brief/domain/grounding.ts` exists
  - [T4.A3] file: `server/src/modules/brief/wiring.ts` exists
  - [T4.A4] grep: `brief` in `server/src/modules/index.ts` expect >=2
  - [T4.A5] grep: `from 'zod'|drizzle-orm|from 'fastify'|db/|node:|modules/(onboarding|intent|blast|smart-diff|project-context|settings)` in `server/src/modules/{brief/domain/*,_shared/redact,_shared/untrusted}.ts` expect 0
  - [T4.A6] grep: `NOT_IMPLEMENTED` in `server/src/modules/brief/{wiring,routes,constants,ports,llm-schema}.ts` expect 0
  - [T4.A7] semantic: the app boots with the brief module registered; `GET`/`POST /pulls/:id/brief` are mounted (never 404) and `BRIEF_JOB_KIND` is registered; no stub runs at import or registration time; at RED-A every locked server test fails only on an assertion or a `NOT_IMPLEMENTED` 5xx/throw, none on an import, boot, migration or route-404 error (risk: normal)
- **Verify (local, targeted):** `pnpm typecheck` in `server`; the step-4 boot smoke.

### T5 — Adapters honour `transportRetries` at both retry layers
- **Track:** backend · **Wave:** 1 · **Depends on:** T1, RED-A
- **Goal:** When `transportRetries` is defined, pass `{ retries }` to `withRetry` and `{ maxRetries }` as the SDK per-request option; otherwise behave exactly as today.
- **Covers:** AC-14
- **Files owned:** modify: `server/src/adapters/llm/openai.ts`, `server/src/adapters/llm/anthropic.ts`, `server/src/platform/container.ts` · unit tests (free): `server/test/llm-single-shot-internal.test.ts`
- **Read-only context:** `server/src/adapters/llm/openai.ts:88-135`, `server/src/adapters/llm/anthropic.ts:89-130`, `server/src/platform/resilience.ts:46-65`, `server/src/platform/container.ts:236-287`, `reviewer-core/src/llm/openrouter.ts:30-75`, `server/src/modules/settings/feature-models.ts:63-82`
- **Steps:** 1. In both `completeStructured` loops: `withRetry(fn, req.transportRetries === undefined ? undefined : { retries: req.transportRetries })` and `create(body, …)` with a second argument `{ maxRetries: req.transportRetries }` only when defined. 2. `complete`, `embed` and the default path stay untouched. 3. OpenRouter (F4): `OpenRouterProvider` (reviewer-core) ignores `transportRetries` and builds its SDK client with `maxRetries: opts.maxRetries ?? 2` (`openrouter.ts:51-56`); its own loop honours `req.maxRetries: 0`. Without touching reviewer-core, add one additive `Container` method `llmSingleShot(id)`: overrides win as in `llm(id)`; `openrouter` → a NEW, uncached `OpenRouterProvider(key, { maxRetries: 0, estimateCost })` (the existing constructor option); `openai`/`anthropic` → `llm(id)` (they honour `transportRetries`). The brief's `ModelResolver` (in `wiring.ts`; T4 starts with `container.llm`, T14 switches it) passes it as `pickAvailableLLM`'s `llmFor`. If this proves impossible without a reviewer-core change, stop the OpenRouter part, keep openai/anthropic, and record "one transport request: UNVERIFIED for openrouter" (Open questions, T13.A7). 4. Internal test: `llmSingleShot('openrouter')` constructs the provider with `maxRetries: 0` (`vi.mock('@devdigest/reviewer-core')` constructor spy, fake secrets) and an injected override is returned unchanged.
- **Insights to read:** —
- **Skills:** `onion-architecture`
- **Risk:** normal — default path unchanged; affects every structured caller only when they opt in.
- **Acceptance:**
  - [T5.A1] cmd: typecheck server
  - [T5.A2] test: `server/test/llm-transport-retries.test.ts` :: "AC-14"
  - [T5.A3] cmd: unit server
  - [T5.A4] test: `server/test/llm-single-shot-internal.test.ts` :: "AC-14"
  - [T5.A5] semantic: no file under `reviewer-core/` changed; `Container.llm(id)` and its cache behave exactly as before; either `llmSingleShot('openrouter')` builds the SDK client with `maxRetries: 0`, or the OpenRouter limitation is recorded as UNVERIFIED (risk: high)
- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run test/llm-transport-retries.test.ts test/llm-single-shot-internal.test.ts test/adapters.test.ts` in `server`.

### T6 — Facts, hunk ranges, signals and path exclusion (pure)
- **Track:** backend · **Wave:** 1 · **Depends on:** T3, T4, RED-A
- **Goal:** Build the deterministic facts object with ids, provenance `sources[]`, caps and redaction, never reading patch line content except dependency names.
- **Covers:** AC-2, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-44
- **Files owned:** modify: `server/src/modules/brief/domain/hunks.ts`, `server/src/modules/brief/domain/facts.ts`, `server/src/modules/brief/domain/signals.ts` · unit tests (free): `server/test/brief-facts-internal.test.ts`
- **Read-only context:** `server/src/modules/brief/types.ts`, `server/src/modules/brief/constants.ts`, `server/src/vendor/shared/contracts/brief.ts:17-65`, `server/src/modules/_shared/redact.ts`
- **Steps:** 1. `parseHunkRanges`: only `@@ -a,b +c,d @@` header lines; `d` absent = 1; drop `d = 0`; first 20 kept; ids `hunk:<fileIndex>.<hunkIndex>`. 2. `buildFacts`: exclude paths per AC-44 first (count `droppedPaths`); order files per AC-8 and number `file:<n>`; findings only when `files_head_sha = head_sha` (AC-5), ordered per AC-8; symbols ordered per AC-8 with NFR-3 caps (15 symbols, 3 callers each, 40 total, 20 endpoints, 10 crons); intent scopes ≤5 items ≤200 chars; issue titles from `sources[]` `kind = issue`, `status = used`, ≤5; description excerpt ≤1,500 chars; titles ≤300 chars; doc paths (AC-9) ≤10 sorted; redact every text fact and count per class; emit exactly 8 `sources` entries per AC-2/AC-5/AC-6/AC-7/AC-9/R8. 3. `deriveSignals` + `parseDependencyFacts` per AC-10 (only `+` lines of manifests, names matching `DEP_NAME_RE`, new-side line from the hunk header arithmetic). 4. Internal tests: tie ordering, 25 hunks, hostile dependency names, adversarial 1 MB patch in < 200 ms.
- **Insights to read:** `server/INSIGHTS.md` › "Read index state and rows in one REPEATABLE READ transaction; reindex writes are not atomic" — blast provenance is taken as given (`index_sha`), not recomputed.
- **Skills:** `security`
- **Risk:** high — untrusted PR content; the AC-3 invariant starts here.
- **Acceptance:**
  - [T6.A1] cmd: typecheck server
  - [T6.A2] test: `server/test/brief-facts.test.ts` :: "AC-4"
  - [T6.A3] test: `server/test/brief-facts.test.ts` :: "AC-8"
  - [T6.A4] test: `server/test/brief-facts.test.ts` :: "AC-44"
  - [T6.A5] semantic: no field of `BriefFacts` is assigned from a patch line other than `DepFact.name`/`line` (risk: high)
- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run test/brief-facts.test.ts test/brief-facts-internal.test.ts` in `server`.

### T7 — Path-only project-context document listing
- **Track:** backend · **Wave:** 0 (runs after T3, before T4) · **Depends on:** —
- **Goal:** Add `ProjectContextService.listDocumentPaths(ws, repoId)` returning discovered document paths without reading any file content (D8).
- **Covers:** AC-9
- **Files owned:** modify: `server/src/modules/project-context/service.ts` · unit tests (free): `server/test/project-context-paths-internal.test.ts`
- **Read-only context:** `server/src/modules/project-context/service.ts:38-61,281-287`
- **Steps:** 1. Public method calling the private `discoverFor` and mapping `files` to `path`; no `readText` call; existing methods unchanged. 2. Internal test with a fake `docs` port asserting `readText` is never called.
- **Insights to read:** —
- **Skills:** `onion-architecture`
- **Risk:** low — additive read method.
- **Acceptance:**
  - [T7.A1] cmd: typecheck server
  - [T7.A2] grep: `async listDocumentPaths\(` in `server/src/modules/project-context/service.ts` expect =1
  - [T7.A3] test: `server/test/project-context-paths-internal.test.ts` :: "AC-9"
  - [T7.A4] semantic: `listDocumentPaths` reads no file content (the fake `docs` port's `readText` is never called) and existing `ProjectContextService` methods are unchanged (risk: low)
- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run test/project-context-paths-internal.test.ts` in `server` (internal test names start "AC-9"). The locked `brief-facts.test.ts` "AC-9" case is gated at T13 (T13.A12).

### T8 — System prompt, injection framing and the input budget (pure)
- **Track:** backend · **Wave:** 1 · **Depends on:** T3, T4, RED-A
- **Goal:** Render facts inside `<untrusted>` blocks with a framing line and guard, hold the 4 claim-rule sentences, and fit the request into `ceil(count × 1.15) ≤ 8000` by the AC-11 shed order.
- **Covers:** AC-11, AC-12, AC-16, AC-39, AC-41
- **Files owned:** modify: `server/src/modules/brief/domain/prompt.ts`, `server/src/modules/brief/domain/budget.ts` · unit tests (free): `server/test/brief-budget-internal.test.ts`
- **Read-only context:** `server/src/modules/onboarding/domain/prompt.ts:12-52,137-200`, `server/src/modules/_shared/untrusted.ts`, `server/src/modules/brief/llm-schema.ts`
- **Steps:** 1. `BRIEF_SYSTEM_PROMPT` contains the AC-16 claim rules verbatim (`BRIEF_CLAIM_RULES`), the evidence-id grammar and "never output a path, line number, URL or id outside the facts". 2. `renderFactsMessage`: each text fact neutralised (`neutralizeUntrusted`, paths with `neutralizePath`) inside `<untrusted>` blocks after the framing line, then `BRIEF_INJECTION_GUARD`. 3. `fitToBudget` counts system + guard + `schemaJson` + user message; sheds whole items in the 8 AC-11 steps, recording `shed` per step; never sheds the protected set; returns `ok: false` when still over (AC-12). 4. Internal tests: shed order determinism, protected items kept.
- **Insights to read:** `server/INSIGHTS.md` › "Wrap repo content in non-review LLM prompts yourself" — module-local guard, `reviewer-core` untouched.
- **Skills:** `security`
- **Risk:** high — prompt-injection boundary.
- **Acceptance:**
  - [T8.A1] cmd: typecheck server
  - [T8.A2] test: `server/test/brief-prompt.test.ts` :: "AC-11"
  - [T8.A3] test: `server/test/brief-prompt.test.ts` :: "AC-16"
  - [T8.A4] test: `server/test/brief-prompt.test.ts` :: "AC-39"
- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run test/brief-prompt.test.ts test/brief-budget-internal.test.ts` in `server`.

### T9 — Grounding, ref resolution, line clipping and text cleaning (pure)
- **Track:** backend · **Wave:** 1 · **Depends on:** T3, T4, RED-A
- **Goal:** Turn model output into risks and focus items whose refs and lines come only from facts.
- **Covers:** AC-17, AC-18, AC-19, AC-20, AC-21, AC-22, AC-42
- **Files owned:** modify: `server/src/modules/brief/domain/grounding.ts`, `server/src/modules/brief/domain/text.ts` · unit tests (free): `server/test/brief-grounding-internal.test.ts`
- **Read-only context:** `server/src/modules/onboarding/domain/grounding.ts:1-160` (inline-code check pattern), `server/src/modules/brief/types.ts`
- **Steps:** 1. `resolveEvidenceRef` implements the AC-18 table exactly (incl. `caller:` file-level inside the PR, `sha = index_sha` outside; symbol outside PR → null; file-less signal → null; context-only types → null). 2. AC-19 clipping to the first intersecting kept hunk; no line when revision unproven. 3. `groundOutput`: drop unknown ids, keep risks with ≥1 ref-bearing resolved id, caps 6 risks / 5 evidence / 3 refs dedup `(path, start_line)`, `kind` copied as-is (already the closed `IntentRiskKind` enum after validation; no mapping branch, D10/R3), basis `finding|inferred`, inferred `high` → `medium` (`adjusted.severity`); focus per AC-20 (≤8, dedup, `basis = model`); `cleanText` per AC-21; AC-22 backtick check against own cited fact values; redact every output string per AC-42 (count `redactions.output`); never redact a path (excluded upstream by AC-44).
- **Insights to read:** —
- **Skills:** `security`
- **Risk:** high — the guarantee that nothing invented reaches the UI.
- **Acceptance:**
  - [T9.A1] cmd: typecheck server
  - [T9.A2] test: `server/test/brief-grounding.test.ts` :: "AC-17"
  - [T9.A3] test: `server/test/brief-grounding.test.ts` :: "AC-18"
  - [T9.A4] test: `server/test/brief-grounding.test.ts` :: "AC-19"
  - [T9.A5] test: `server/test/brief-grounding.test.ts` :: "AC-22"
- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run test/brief-grounding.test.ts test/brief-grounding-internal.test.ts` in `server`.

### T10 — Degraded brief, assembly and the 64 KiB storage limit (pure)
- **Track:** backend · **Wave:** 2 · **Depends on:** T6, T9
- **Goal:** Build the AC-23 degraded content, assemble `PrRiskBrief` with coverage, and trim deterministically to ≤65,536 UTF-8 bytes, with a defined outcome when even the degraded brief does not fit (D16).
- **Covers:** AC-23, AC-32, AC-42
- **Files owned:** modify: `server/src/modules/brief/domain/degraded.ts`, `server/src/modules/brief/domain/assemble.ts` · unit tests (free): `server/test/brief-assemble-internal.test.ts`
- **Read-only context:** `server/src/modules/brief/domain/grounding.ts`, `server/src/modules/brief/constants.ts`
- **Steps:** 1. `buildDegradedContent`: `summary` null (set in assembly), P2 signal risks (fixed templates, `medium`, `basis = signal`, refs per AC-18), focus from CRITICAL then WARNING findings (`basis = finding`, `reason` = redacted title) then core files by churn (`basis = core_change`), ≤8, refs per AC-18/AC-19; all strings redacted. 2. `assembleBrief` fills `coverage` (`llm`, `error`, counters). 3. `fitStorageLimit` measures the UTF-8 byte length of `JSON.stringify(brief)` (a pure `TextEncoder` count, no `node:*` import in the domain), applies the 5 AC-32 steps one item at a time, re-measuring, counting each step in `coverage.trimmed`; returns null when still over. The same function is used for the degraded brief (D16): its result is the deterministic list truncation; null means the caller ends the attempt `failed`/`brief_too_large` with no brief group. 4. Internal tests in `brief-assemble-internal.test.ts`, names starting "AC-32": (a) an LLM brief of > 65,536 bytes is trimmed in the exact step order with counters; (b) a degraded brief inflated past the limit (oversized fixture values) is trimmed by the same steps; (c) a brief whose non-trimmable part alone exceeds the limit returns null for both the LLM and the degraded variant; (d) identical input → identical output (NFR-4).
- **Insights to read:** —
- **Skills:** `security`
- **Risk:** normal — pure, fully covered by locked tests.
- **Acceptance:**
  - [T10.A1] cmd: typecheck server
  - [T10.A2] test: `server/test/brief-degraded.test.ts` :: "AC-23"
  - [T10.A3] test: `server/test/brief-degraded.test.ts` :: "AC-42"
  - [T10.A4] test: `server/test/brief-assemble-internal.test.ts` :: "AC-32"
  - [T10.A5] semantic: `fitStorageLimit` never returns a brief over 65,536 UTF-8 bytes, counts every removal in `coverage.trimmed`, and returns null (never a silently cut brief) when the limit cannot be met, for both LLM and degraded briefs (risk: normal)
- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run test/brief-degraded.test.ts test/brief-assemble-internal.test.ts` in `server`.

### T11 — Lifecycle derivations, stale reasons and fingerprint canonicalisation (pure)
- **Track:** backend · **Wave:** 1 · **Depends on:** T4, RED-A
- **Goal:** Derive `latest_generation` (expired lease → `failed`/`interrupted` without a write), stale reasons, the canonical fingerprint and the single shared `computeBriefFingerprint` (D15), plus the pure `createDeadline` (D6).
- **Covers:** AC-24, AC-25, AC-26, AC-27, AC-29, AC-31
- **Files owned:** modify: `server/src/modules/brief/domain/lifecycle.ts` · unit tests (free): `server/test/brief-lifecycle-internal.test.ts`
- **Read-only context:** `server/src/modules/onboarding/domain/lifecycle.ts:20-90`
- **Steps:** 1. `deriveLatestGeneration`: null when no `generation_id`; `queued|running` with `leaseActive = false` → `failed`/`interrupted`. 2. `staleReasons`: `head_changed` when `brief.head_sha ≠ prHeadSha`; `inputs_changed` when both fingerprints exist and differ; none when brief null. 3. `canonicalFingerprint`: a fixed-order JSON of the 8 AC-26 components (sorted finding pairs; R10 choice). `computeBriefFingerprint(input, sha256)` = `sha256(canonicalFingerprint(input))` — the only fingerprint function; the runner (T13) and `getState` (T14) both call it. 4. `createDeadline(startMs, budgetMs)` returns `{ atMs: startMs + budgetMs, remainingMs: (now) => max(0, atMs − now) }`. 5. `classifyLlmError` mirrors onboarding's mapping. 6. Internal tests (names start "AC-25" / "AC-29" / "AC-26" / "AC-31"): `deriveLatestGeneration` for every status × lease combination (expired `queued|running` → `failed`/`interrupted`, AC-29), `staleReasons` cases (AC-25); fingerprint permutation-invariant, changes for each of the 8 components, two independently built `FingerprintInput`s from the same rows give the same hash; deadline arithmetic incl. clamp at 0.
- **Insights to read:** —
- **Skills:** —
- **Risk:** normal — pure.
- **Acceptance:**
  - [T11.A1] cmd: typecheck server
  - [T11.A2] test: `server/test/brief-lifecycle-internal.test.ts` :: "AC-25"
  - [T11.A6] test: `server/test/brief-lifecycle-internal.test.ts` :: "AC-29"
  - [T11.A3] semantic: `canonicalFingerprint` output is identical for permuted finding inputs and differs when any one of the 8 components changes (risk: normal)
  - [T11.A4] test: `server/test/brief-lifecycle-internal.test.ts` :: "AC-26"
  - [T11.A5] grep: `export function computeBriefFingerprint\(` in `server/src/modules/brief/domain/lifecycle.ts` expect =1
- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run test/brief-lifecycle-internal.test.ts` in `server`.

### T12 — Brief repository: scoped reads, single-statement claim, lease-aware CAS, reaper
- **Track:** backend · **Wave:** 1 · **Depends on:** T2, T4, RED-A
- **Goal:** Implement `BriefRepository` per §Interfaces with every lifecycle write as one conditional statement on the DB clock (D4, D5).
- **Covers:** AC-28, AC-29, AC-30, AC-32, AC-34, AC-36, AC-38
- **Files owned:** modify: `server/src/modules/brief/repository.ts` · unit tests (free): `server/test/brief-repository-internal.it.test.ts`
- **Read-only context:** `server/src/modules/onboarding/repository.ts:1-202`, `server/src/modules/smart-diff/repository.ts:42-92`, `server/src/modules/intent/repository.ts:63-83`, `server/src/db/schema/reviews.ts`
- **Steps:** 1. `getPr` filters by `workspace_id` (AC-38); `getPrForJob` by id only (job payload). 2. `getFindingsForHead` reuses the smart-diff "latest review per agent, `kind = review`" CTE, returning open findings, `(id, status)` pairs and `reviewForHead`. 3. `getStoredIntent` maps `pr_intent` (issue titles from `sources`). 4. `readRow` selects attempt + brief columns, `leaseActive` as SQL, `dbNow` via `mapWith`; parses `json` with `PrRiskBrief.safeParse` only when `schema_version` is not null (else null, AC-27). 5. `claim`: `INSERT … ON CONFLICT (pr_id) DO UPDATE … setWhere NOT leaseActive`, resetting attempt columns only. 6. `markRunning`, `finish`, `failQueued` per AC-30 predicates; `finish` writes the brief group with the D5 `CASE`; `FinishInput.brief` is nullable and a null brief writes the attempt group only — used for `revision_changed`, for the D6 fact-collection timeout (`internal`) and for the D16 terminal `brief_too_large` when even the degraded brief does not fit. 7. `checkOwnership` = one read of `generation_id`, `status`, live lease, PR `head_sha`, `files_head_sha`. 8. `reapInterrupted` marks all `queued|running`. 9. Never return raw SQL errors upward beyond the driver error (the global handler masks 5xx). 10. Internal integration test `brief-repository-internal.it.test.ts` (Docker, `test/helpers/pg.ts`, calls `BriefRepository` directly — no route, no runner; names start "AC-28" / "AC-29" / "AC-30" / "AC-32" / "AC-38"): single-statement claim and no claim while a lease is live; expired leases re-claimable; every transition with wrong `generation_id`, wrong status or expired lease affects 0 rows; `finish` with `brief: null` keeps the brief group byte-identical and the D5 `CASE` keeps an `ok` brief on a failed attempt; `getPr` scoped by workspace.
- **Insights to read:** `server/INSIGHTS.md` › "Drizzle: decode `now()` with mapWith; setWhere reads the existing row" — claim in `setWhere`; › "\"Failed query\" toast on a new route = dev DB missed a migration, and 5xx leaked SQL".
- **Skills:** `onion-architecture`, `postgresql-table-design`, `security`
- **Risk:** high — `server/src/modules/**/repository*` (security-critical), authz scoping and concurrency.
- **Acceptance:**
  - [T12.A1] cmd: typecheck server
  - [T12.A2] test: `server/test/brief-repository-internal.it.test.ts` :: "AC-28"
  - [T12.A3] test: `server/test/brief-repository-internal.it.test.ts` :: "AC-30"
  - [T12.A4] grep: `\.select\(` in `server/src/modules/brief/service.ts` expect 0
  - [T12.A5] semantic: every UPDATE in `BriefRepository` has `generation_id`, expected status and (for `queued→running`, `running→terminal`) the lease predicate in its WHERE; no SELECT precedes a write in the same method (risk: high)
  - [T12.A6] test: `server/test/brief-repository-internal.it.test.ts` :: "AC-32"
  - [T12.A7] semantic: `finish` with `brief: null` (D16 `brief_too_large`, `revision_changed`, D6 `internal`) updates only attempt-group columns; `json`, `generated_at` and every other brief-group column of an existing row stay byte-identical (risk: high)
  - [T12.A8] test: `server/test/brief-repository-internal.it.test.ts` :: "AC-29"
- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run test/brief-repository-internal.it.test.ts` in `server` (Docker). The locked route-level AC-28/AC-29/AC-30 cases are gated at T14 (T14.A12-A14) and the locked AC-32 case at T13 (T13.A13), because they need the routes and the runner.

### T13 — Generation runner (the job handler)
- **Track:** backend · **Wave:** 3 · **Depends on:** T5, T6, T7, T8, T9, T10, T11, T12
- **Goal:** One attempt end to end: running → facts → ownership/revision check → one provider request → grounding → assembly → terminal CAS; never throws.
- **Covers:** AC-1, AC-3, AC-9, AC-13, AC-15, AC-30, AC-31, AC-32, AC-33, AC-36, AC-40, AC-43
- **Files owned:** modify: `server/src/modules/brief/generate.ts` · unit tests (free): `server/test/brief-runner-internal.test.ts`
- **Read-only context:** `server/src/modules/onboarding/generate.ts:150-360`, `server/src/modules/brief/ports.ts`, `server/src/platform/jobs.ts:45-85`
- **Steps:** 0. First statement of `run`: `const deadline = createDeadline(clock.now(), HANDLER_DEADLINE_MS)` — the one deadline object of the attempt, passed explicitly to every phase helper below (no phase creates its own timer from scratch). 1. `markRunning` (0 rows → return). 2. Record snapshot `head_sha`/`files_head_sha` (AC-33); read files, roles via `buildSmartDiff` (ports supply it), intent, blast (`BlastReader`), findings, doc paths (`DocPathLister`, failures → null); `buildFacts`. The whole collection runs under `withTimeout(deadline.remainingMs(now) − TERMINAL_WRITE_RESERVE_MS − MIN_LLM_WINDOW_MS)`; timeout → `finish` `failed`/`internal` with `brief: null`. 3. Check the budget, then resolve model (`ConfigError` → `no_llm_key` + degraded, AC-15) and compute the fingerprint with `computeBriefFingerprint` (D15, the same function `getState` uses); `fitToBudget` (`ok: false` → `input_too_large`, no request). 4. `checkOwnership`: not owned → stop, write nothing; head or files SHA changed → `finish` `failed`/`revision_changed`, attempt group only. 5. LLM window = min(`LLM_TIMEOUT_MS`, `deadline.remainingMs(now)` − `TERMINAL_WRITE_RESERVE_MS`); below `MIN_LLM_WINDOW_MS` → no request, `llm_timeout` + degraded; else one `completeStructured` with `maxRetries: 0`, `transportRetries: 0`, `maxTokens: 6000`, `timeoutMs` = the window, inside `withTimeout(window)`, `.catch` attached first. 6. Errors → `llm_schema|llm_timeout|llm_error` → degraded brief (AC-23); an unknown `kind` is an `llm_schema` failure (D10). 7. Ground, assemble (pure, never skipped by the deadline), `fitStorageLimit`; null → `brief_too_large` + degraded brief through `fitStorageLimit` again; null again → `finish` `failed`/`brief_too_large` with `brief: null` (D16). 8. Re-read head (AC-33, commit with snapshot SHA), `cost_usd` via `estimateCost`, `finish` — always attempted, even when the deadline has passed (the reserve exists for it; the lease predicate still guards it); 0 rows → stop silently. 9. Outer try/catch → `failed`/`internal`, never rethrow; logs only AC-43 fields. 10. Internal tests (`brief-runner-internal.test.ts`, fake clock + fake ports, names start "AC-31"): slow fact collection consumes the budget → no provider call, `internal`, terminal write attempted; a slow model resolution shrinks the LLM window to `remaining − reserve`; a window under `MIN_LLM_WINDOW_MS` → no provider call, `llm_timeout` + degraded; the terminal `finish` is called in every path with ≥ `TERMINAL_WRITE_RESERVE_MS` left on the fake clock; degraded-over-limit → `finish` with `brief: null`, `brief_too_large`.
- **Insights to read:** root `INSIGHTS.md` › "Plan once, deadline once: pass one absolute deadline through every phase" — one handler deadline; › "Never point an error at an automatic paid re-run" — no retry on failure.
- **Skills:** `onion-architecture`, `security`
- **Risk:** high — paid call count, untrusted content, secret handling, concurrency.
- **Acceptance:**
  - [T13.A1] cmd: typecheck server
  - [T13.A2] test: `server/test/brief-generate.it.test.ts` :: "AC-3"
  - [T13.A3] test: `server/test/brief-generate.it.test.ts` :: "AC-13"
  - [T13.A4] test: `server/test/brief-generate.it.test.ts` :: "AC-33"
  - [T13.A5] test: `server/test/brief-generate.it.test.ts` :: "AC-43"
  - [T13.A6] grep: `IntentService|intentService|ensure\(|regenerate\(` in `server/src/modules/brief/**/*.ts` expect 0
  - [T13.A7] semantic: exactly one `completeStructured` call site exists in `generate.ts`, with `maxRetries: 0` and `transportRetries: 0`, and no loop or retry wraps it; for `openai`/`anthropic` this yields exactly one HTTP request per attempt (T5 seam test); for `openrouter` one request holds only if the provider came from T5's single-shot factory (SDK `maxRetries: 0`), otherwise the report states "one transport request: UNVERIFIED for openrouter" (risk: high)
  - [T13.A8] test: `server/test/brief-runner-internal.test.ts` :: "AC-31"
  - [T13.A9] grep: `createDeadline\(` in `server/src/modules/brief/generate.ts` expect =1
  - [T13.A10] grep: `computeBriefFingerprint\(` in `server/src/modules/brief/generate.ts` expect =1
  - [T13.A12] test: `server/test/brief-facts.test.ts` :: "AC-9"
  - [T13.A13] test: `server/test/brief-generate.it.test.ts` :: "AC-32"
  - [T13.A11] semantic: one `Deadline` created at handler start is the only time budget in `generate.ts`; fact collection, model resolution, the LLM window (min(45 s, remaining − reserve)) and the terminal CAS all derive from it; every path ends in an attempted `finish` with the reserve left (risk: high)- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run test/brief-runner-internal.test.ts test/brief-generate.it.test.ts` in `server` (Docker).

### T14 — Service, routes, wiring, boot reaper and Phase A runtime verification
- **Track:** backend · **Wave:** 4 · **Depends on:** T11, T12, T13
- **Goal:** `GET`/`POST /pulls/:id/brief` with workspace scoping, stale computation, claim/enqueue/`enqueue_failed`, rate limit, job registration and the boot reaper; then prove it on the live stack.
- **Covers:** AC-24, AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-34, AC-35, AC-38
- **Files owned:** modify: `server/src/modules/brief/service.ts`, `server/src/modules/brief/routes.ts`, `server/src/modules/brief/wiring.ts`, `server/src/app.ts` · unit tests (free): `server/test/brief-service-internal.test.ts`, `server/test/brief-latency.it.test.ts`
- **Read-only context:** `server/src/modules/onboarding/routes.ts:21-67`, `server/src/modules/onboarding/service.ts`, `server/src/app.ts:82-95,138-175`, `server/src/modules/blast/routes.ts:17-33`, `server/src/modules/intent/routes.ts:20-27`
- **Steps:** 1. Service: non-UUID → `AppError` 400 `invalid_pr_id` (D7); `getPr` missing → `NotFoundError`; `getState` reads the row, derives generation, computes `stale_reasons` with the current fingerprint from `computeBriefFingerprint(input, sha256)` (D15: the same domain function and the same injected `Sha256` the runner uses; inputs from DB reads + blast `index_sha` + `ModelResolver.choose`; the service imports no `node:*`). 2. `requestGeneration`: `claim`; claimed → enqueue `{ prId, generationId }`; enqueue throws → `failQueued` + `AppError` 503 `brief_enqueue_failed`; not claimed → return the active generation. 3. `wiring.ts` builds the service and runner from the container (D12); `ModelResolver.resolve` uses `pickAvailableLLM(choice, (p) => container.llmSingleShot(p))` (T5, F4). 4. Routes thin: `getContext`, one service call. 5. `app.ts`: reaper block after the onboarding one, non-fatal. 6. NFR-1 benchmark (unlocked, name starts "NFR-1"). 7. Runtime verification (T14.A9).
- **Insights to read:** `server/INSIGHTS.md` › "Merged \"intent layer\" was only Stage A+B: no route, so the UI showed \"Couldn't load the intent\"" — live-check the route; › "A min(1) on a body path makes Zod answer 422 before the service can answer 400" — D7.
- **Skills:** `onion-architecture`, `fastify-best-practices`, `security`
- **Risk:** high — authz, rate limit, lifecycle entry points.
- **Acceptance:**
  - [T14.A1] cmd: typecheck server
  - [T14.A2] test: `server/test/brief-lifecycle.it.test.ts` :: "AC-24"
  - [T14.A3] test: `server/test/brief-lifecycle.it.test.ts` :: "AC-26"
  - [T14.A4] test: `server/test/brief-lifecycle.it.test.ts` :: "AC-34"
  - [T14.A5] test: `server/test/brief-lifecycle.it.test.ts` :: "AC-38"
  - [T14.A6] cmd: integration server
  - [T14.A7] cmd: locked
  - [T14.A8] grep: `platform/container|Repository\(` in `server/src/modules/brief/service.ts` expect 0
  - [T14.A9] semantic: Phase A runtime verification on the local stack after `pnpm db:migrate` (dev DB) and a server restart, steps IN ORDER, each a separate PASS/FAIL/UNVERIFIED line in the verification report; a `failed` generation NEVER satisfies steps 1-3: (1) success — `GET` on a synced PR returns `brief: null, latest_generation: null`; `POST` → 202; polling reaches `succeeded` with `coverage.llm = ok`, a non-empty `summary`, ≥1 risk and ≥1 focus item, and every ref's `path` (and line, when present) present in that PR's files/facts; (2) cache reuse — a second `GET` (and a page reload) makes no new provider request (provider call count / server log unchanged) and returns the same `generated_at`; (3) stale — after the PR head changes (re-sync to a new head, or a dev-DB `head_sha` update recorded in the report) `GET` shows `stale_reasons` ∋ `head_changed`; `POST` Regenerate reaches `succeeded` with the new `head_sha` and a new `generated_at`; (4) degraded — with the provider unavailable or no key configured, a generation ends `failed` with `no_llm_key`/`llm_error`, `coverage.llm = failed`, and the deterministic fields (`sources`, signal risks, finding/core-change focus) intact; (5) preserved — a FAILED regeneration over the good brief of step 3 leaves its `json` and `generated_at` unchanged; (6) a second server boot reaps a forced `running` row to `interrupted`. If no real provider key is available, step 1-3's live-LLM path is reported UNVERIFIED and steps 1-3 run only against a clearly labelled local fake provider (a throwaway harness under `~/.claude/plans/pr-risk-brief/` building the app with `ContainerOverrides`, never committed, no dev-mode switch added to `server/`) and are reported as "fake provider", not as live (risk: high)
  - [T14.A10] grep: `createHash\(` in `server/src/modules/brief/**/*.ts` expect =1
  - [T14.A11] grep: `computeBriefFingerprint\(` in `server/src/modules/brief/service.ts` expect =1
  - [T14.A12] test: `server/test/brief-lifecycle.it.test.ts` :: "AC-28"
  - [T14.A13] test: `server/test/brief-lifecycle.it.test.ts` :: "AC-29"
  - [T14.A14] test: `server/test/brief-lifecycle.it.test.ts` :: "AC-30"
  - [T14.A15] test: `server/test/brief-lifecycle.it.test.ts` :: "AC-25"
- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run test/brief-service-internal.test.ts test/brief-lifecycle.it.test.ts` in `server`; then the T14.A9 live check (evidence → `~/.claude/plans/pr-risk-brief/verification-report.md`).

### T15 — Client stubs (Phase B Wave 0, executed after Gate A)
- **Track:** ui · **Wave:** 0 · **Depends on:** T1, Gate A
- **Goal:** Provide every client symbol the locked client tests import, rendering `null` or throwing `NOT_IMPLEMENTED`.
- **Covers:** —
- **Files owned:** create: `client/src/lib/hooks/brief.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard/PrBriefCard.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard/index.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/RiskAreas/RiskAreas.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/RiskAreas/index.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/ReviewFocus/ReviewFocus.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/ReviewFocus/index.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/useBriefDeepLink.ts` · modify: `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/helpers.ts`
- **Read-only context:** `client/src/lib/hooks/onboarding.ts:1-58`, `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/IntentCard/index.ts`
- **Steps:** 1. Hooks and `parseBriefDeepLink`/`useBriefDeepLink` with the §Interfaces signatures, body `throw new Error('NOT_IMPLEMENTED')` — thrown only when called, never at module scope. 2. Components with §Interfaces props returning `null`; barrel `index.ts` per folder. 3. No existing component imports or calls the stubs yet (DiffTab, OverviewTab and PrDetailView are wired in T19/T22), so the app and every existing client test are unaffected.
- **Insights to read:** —
- **Skills:** `frontend-architecture`
- **Risk:** low — stubs.
- **Acceptance:**
  - [T15.A1] cmd: typecheck client
  - [T15.A2] file: `client/src/lib/hooks/brief.ts` exists
  - [T15.A3] file: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard/index.ts` exists
  - [T15.A4] semantic: importing every stub module has no side effect (no throw at module scope); the client app builds and the existing DiffTab/OverviewTab tests still pass; at RED-B every locked client test fails only on an assertion or a `NOT_IMPLEMENTED` throw, never on a missing export, import or render-time crash unrelated to the stub (risk: low)
- **Verify (local, targeted):** `pnpm typecheck` in `client`; `pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/DiffTab"` (the only existing test folder touching a modified file).

### T16 — Brief hooks and query key
- **Track:** ui · **Wave:** 5 · **Depends on:** T15, RED-B
- **Goal:** `usePrBrief` polls every 2 s while active and stops at a terminal status or unmount; `useGeneratePrBrief` posts once and seeds a queued generation.
- **Covers:** AC-48, AC-62
- **Files owned:** modify: `client/src/lib/hooks/brief.ts`, `client/src/lib/hooks/keys.ts`
- **Read-only context:** `client/src/lib/hooks/onboarding.ts:13-58`, `client/src/lib/hooks/intent.ts:1-35`, `client/src/lib/providers.tsx:32-49`, `client/src/lib/api.ts:8-20`
- **Steps:** 1. `queryKeys.prBrief(prId) = ["pr-brief", prId]`. 2. `usePrBrief`: GET `/pulls/${prId}/brief`, `enabled: !!prId`, `refetchInterval` per status, `meta: { inlineError: true }` (D14). 3. `useGeneratePrBrief`: POST, `meta: { inlineError: true }`, on success set `latest_generation` queued (keep `brief`, `stale`, `stale_reasons`, `pr_head_sha`) and invalidate. 4. Grep `/pulls/:id/brief` in `server/src/modules/brief/routes.ts`.
- **Insights to read:** `client/INSIGHTS.md` › "Don't toast mutation errors in components" — `meta.inlineError`; › "Per-query retry overrides on hooks".
- **Skills:** `frontend-architecture`, `react-best-practices`
- **Risk:** normal.
- **Acceptance:**
  - [T16.A1] cmd: typecheck client
  - [T16.A2] test: `client/src/lib/hooks/brief.test.ts` :: "AC-48"
  - [T16.A3] grep: `/pulls/:id/brief` in `server/src/modules/brief/routes.ts` expect >=1
- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run src/lib/hooks/brief.test.ts` in `client`.

### T17 — Brief strings under `prReview.overview.brief.*`
- **Track:** ui · **Wave:** 5 · **Depends on:** RED-B
- **Goal:** Add every key named in AC-46..AC-67 and the State matrix, including one key per source kind, status, reason, error code, basis and stale reason.
- **Covers:** AC-64
- **Files owned:** modify: `client/messages/en/prReview.json`
- **Read-only context:** `client/messages/en/prReview.json:142-174`, `client/src/vendor/shared/contracts/brief.ts`
- **Steps:** 1. Add `overview.brief` beside `overview.intent`: `title`, `emptyTitle`, `emptyBody`, `generate`, `regenerate`, `generating`, `regenerating`, `noReviewForHead`, `provenance.{review,brief,reviewSummary,briefCost}`, `riskAreas`, `noRisks`, `riskBasis.{finding,inferred,signal}`, `basis.{finding,core_change}`, `severity.{high,medium,low}`, `reviewFocus`, `outsideDiff`, `nav.{lineStale,lineNotShown,fileNotInDiff,back}`, `stale.{head_changed,inputs_changed}`, `source.<8 kinds>`, `sourceStatus.<6>`, `sourceReason.<13>`, `degraded`, `error.<11 codes + rate_limited + enqueue_failed>`, `loadError`, `retry`, `settingsLink`, `generatedAt`, `model`, `shedTooltip`. 2. Plain English, ICU params only.
- **Insights to read:** `client/INSIGHTS.md` › "Keep shared src/components free of their own i18n namespace" — diff-viewer stays wordless.
- **Skills:** —
- **Risk:** low.
- **Acceptance:**
  - [T17.A1] cmd: typecheck client
  - [T17.A2] test: `client/src/test/brief-i18n.test.ts` :: "AC-64"
- **Verify (local, targeted):** `pnpm exec vitest run src/test/brief-i18n.test.ts` in `client`.

### T18 — Diff-viewer line anchors and controlled open state
- **Track:** ui · **Wave:** 5 · **Depends on:** RED-B
- **Goal:** Stable anchors (`data-file-path`, `data-new-line`), a wordless `lineCurrent` slot rendering `aria-current="location"`, a focusable file header and optional controlled open state in `DiffViewer` (D13), without changing commenting.
- **Covers:** AC-54, AC-55
- **Files owned:** modify: `client/src/components/diff-viewer/types.ts`, `client/src/components/diff-viewer/CodeLine/CodeLine.tsx`, `client/src/components/diff-viewer/FileCard/FileCard.tsx`, `client/src/components/diff-viewer/DiffViewer/DiffViewer.tsx` · unit tests (free): `client/src/components/diff-viewer/anchors.test.tsx`
- **Read-only context:** `client/src/components/diff-viewer/CodeLine/CodeLine.tsx:13-80`, `client/src/components/diff-viewer/FileCard/FileCard.tsx:33-121`, `client/src/components/diff-viewer/DiffViewer/DiffViewer.tsx:15-44`, `client/src/components/diff-viewer/test-utils.tsx`
- **Steps:** 1. `FileAnnotations.lineCurrent?`. 2. `CodeLine`: `data-new-line={ln.newNo}` on non-hunk rows; `aria-current="location"` when the new `current` prop is true. 3. `FileCard`: header gets `data-file-path`, `tabIndex={-1}`; passes `annotations.lineCurrent`. 4. `DiffViewer`: optional `fileOpen?: Readonly<Record<string, boolean>>` and `onFileOpenChange?`; undefined keeps today's uncontrolled behaviour. 5. Existing diff-viewer tests stay green.
- **Insights to read:** `client/INSIGHTS.md` › "Wrap diff-viewer tests via render's wrapper option"; › "[REVIEW NEEDED] Group-level expand-all needs FileCard, not DiffViewer".
- **Skills:** `frontend-architecture`, `react-best-practices`
- **Risk:** normal — shared component used by every diff.
- **Acceptance:**
  - [T18.A1] cmd: typecheck client
  - [T18.A2] cmd: unit client
  - [T18.A3] grep: `data-new-line` in `client/src/components/diff-viewer/CodeLine/CodeLine.tsx` expect =1
- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run src/components/diff-viewer` in `client`.

### T19 — Files changed deep link (`file`, `line`, `sha`) and back button
- **Track:** ui · **Wave:** 6 · **Depends on:** T17, T18
- **Goal:** Validate the params, open group and file, scroll and mark the line for ≥2 s, focus the header, show the AC-54..AC-56 notices, and offer `brief.nav.back` (AC-66).
- **Covers:** AC-54, AC-55, AC-56, AC-66
- **Files owned:** modify: `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/useDiffUiState.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/useBriefDeepLink.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/helpers.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/constants.ts` · unit tests (free): `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/useBriefDeepLink.test.tsx`
- **Read-only context:** `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.tsx:40-154`, `client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailView/PrDetailView.tsx:89-98`, `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/_components/SmartDiffView/SmartDiffView.tsx`
- **Steps:** 1. `parseBriefDeepLink(params, paths, headSha, diffSha)`: `file` must equal a current PR path (else `fileNotInDiff`, no scroll); `line` integer 1..1,000,000 else ignored; `line` honoured only when `sha` matches `^[0-9a-f]{7,40}$`, equals `headSha` (PR `head_sha`, AC-54) AND equals `diffSha` (the ACTUAL loaded diff revision `smartDiff.head_sha`, R12); any mismatch, a null `diffSha` or a smart-diff error → file-level + `lineStale`, no row marked. `DiffTab` passes `diffSha = smartDiff?.head_sha ?? null` and `diffLoaded` (data or error settled); the hook does nothing until `diffLoaded`. 2. `openGroup(role)` action (idempotent open). 3. `useBriefDeepLink`: on params change (after `diffLoaded`), open the role group (Smart order) and the file (both orders via controlled `fileOpen`), then after render find the header by `getAttribute('data-file-path')`, scroll the `data-new-line` row (or header; `lineNotShown` when absent), set `currentLine` for `BRIEF_HIGHLIGHT_MS = 2000`, focus the header. 4. Notices in a `role="status"` line; back button (`router.push` to `?tab=overview`) when `file` is present. 5. Original order (EC-31) works.
- **Insights to read:** `client/INSIGHTS.md` › "In DiffTab tests, waiting on a file name doesn't prove reviews loaded"; › "A dialog opened by a URL flag must clear the flag when it shows nothing" — notices never block the tab.
- **Skills:** `frontend-architecture`, `react-best-practices`, `security`
- **Risk:** normal — untrusted URL params, validated against the file list.
- **Acceptance:**
  - [T19.A1] cmd: typecheck client
  - [T19.A2] test: `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.deeplink.test.tsx` :: "AC-54"
  - [T19.A3] test: `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.deeplink.test.tsx` :: "AC-56"
  - [T19.A4] test: `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.deeplink.test.tsx` :: "AC-66"
  - [T19.A5] grep: `querySelector\(\s*\`` in `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/useBriefDeepLink.ts` expect 0
  - [T19.A6] test: `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.deeplink.test.tsx` :: "AC-55"
  - [T19.A7] semantic: in-diff: a valid `file`+`line`+`sha` equal to both the PR head and the loaded `smartDiff.head_sha` opens Files changed at the file, marks the `data-new-line` row with `aria-current="location"` for ≥2 s and focuses the header; `sha` equal to the PR head but different from (or without) the loaded diff revision → file header only + `brief.nav.lineStale`, no row marked; proven by the locked AC-54 cases and the hook's own unit tests (risk: normal)
- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/DiffTab"` in `client`.

### T20 — Ref links, Risk areas and Review focus
- **Track:** ui · **Wave:** 6 · **Depends on:** T16, T17
- **Goal:** Render risks and focus items as plain text with accessible refs: in-diff refs push the deep-link URL; outside refs open `githubBlobUrl` in a new tab or render plain text.
- **Covers:** AC-52, AC-53, AC-54, AC-57, AC-63, AC-65
- **Files owned:** create: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefRef/BriefRef.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefRef/index.ts` · modify: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/RiskAreas/RiskAreas.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/ReviewFocus/ReviewFocus.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/helpers.ts` · unit tests (free): `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefRef/BriefRef.test.tsx`
- **Read-only context:** `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/IntentCard/constants.ts:16`, `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BlastRadiusCard/helpers.ts:22-40`, `client/src/lib/github-urls.ts:24-37`
- **Steps:** 1. `briefDiffHref(repoId, number, ref)` builds `?tab=diff&file=<encoded>&line=<start>&sha=<sha>` (omits `line`/`sha` when `start_line` null); `formatRef` gives `path:start-end` / `path:line` / `path`. 2. `BriefRef`: `location: diff` → button calling `onNavigateRef(briefDiffHref(…))` (the parent uses `router.push`, never `replace`; the target tab is Files changed with `file` + `line` + `sha`, line-level only when Files changed later validates `sha`, T19); `location: outside_diff` with non-null `sha` and `repoFullName` → `<a href={githubBlobUrl(repoFullName, sha, path, start_line)} target="_blank" rel="noopener noreferrer">` + `brief.outsideDiff` (AC-57, never an in-app navigation); `outside_diff` with `sha` null or `repoFullName` null → plain text + `brief.outsideDiff`, no link, no button; visual truncation with full `path:line` in `title`. 3. `RiskAreas`: icon (`RISK_ICON`), title, severity text + colour, basis label, first ref, expand button (`aria-expanded`, click/Enter/Space) revealing explanation and all refs; empty → `brief.noRisks`. 4. `ReviewFocus`: count badge, ordered list `ref — reason`, basis label for `finding|core_change`, null reason → ref only. 5. All text as React text nodes (no Markdown/HTML).
- **Insights to read:** `client/INSIGHTS.md` › "Blast Radius links pin to index_sha, and a degraded index is never \"no callers\"" — outside refs use the ref's own `sha`.
- **Skills:** `frontend-architecture`, `react-best-practices`, `security`
- **Risk:** normal — untrusted text rendering.
- **Acceptance:**
  - [T20.A1] cmd: typecheck client
  - [T20.A2] test: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/RiskAreas/RiskAreas.test.tsx` :: "AC-52"
  - [T20.A3] test: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/ReviewFocus/ReviewFocus.test.tsx` :: "AC-53"
  - [T20.A4] test: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/ReviewFocus/ReviewFocus.test.tsx` :: "AC-65"
  - [T20.A6] test: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/ReviewFocus/ReviewFocus.test.tsx` :: "AC-54"
  - [T20.A7] test: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/RiskAreas/RiskAreas.test.tsx` :: "AC-57"
  - [T20.A8] test: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/ReviewFocus/ReviewFocus.test.tsx` :: "AC-57"
  - [T20.A9] semantic: in-diff refs only call `onNavigateRef` with the AC-54 href (file + line + sha, or file only when `start_line` is null); outside-diff refs only ever render a new-tab GitHub blob link with `rel="noopener noreferrer"` or, when `sha`/`repoFullName` is null, plain text with `brief.outsideDiff` — never an in-app navigation (risk: normal)
  - [T20.A5] grep: `dangerouslySetInnerHTML|<Markdown` in `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/{RiskAreas,ReviewFocus,BriefRef}/*.tsx` expect 0
- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components"` in `client`.

### T21 — `PrBriefCard`: states, precedence, verdict provenance, cost, sources
- **Track:** ui · **Wave:** 7 · **Depends on:** T16, T17, T20
- **Goal:** Render the PR Brief section for every State-matrix row with the 10-row control precedence.
- **Covers:** AC-46, AC-47, AC-48, AC-49, AC-50, AC-51, AC-58, AC-59, AC-60, AC-61, AC-62, AC-63, AC-67
- **Files owned:** modify: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard/PrBriefCard.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/helpers.ts` (adds `controlRow` only; T20's `briefDiffHref`/`formatRef` untouched) · create: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard/styles.ts` · unit tests (free): `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard/precedence.test.ts`
- **Read-only context:** `client/src/app/repos/[repoId]/pulls/[number]/_components/VerdictBanner/VerdictBanner.tsx:13-40`, `client/src/app/repos/[repoId]/pulls/[number]/_components/ReviewRunAccordion/ReviewRunAccordion.tsx:56,138-151`, `client/src/components/run-cost-badge/RunCostBadge.tsx:19`, `client/src/lib/toast.tsx:34`, `client/src/vendor/ui/nav.ts` (Settings item href)
- **Steps:** 1. Add `controlRow(state, mutationPending, queryState)` to `OverviewTab/helpers.ts` (pure; T21 runs after T20, so the file already holds T20's helpers): it picks one of the 10 precedence rows; unit-test all 10 rows plus tie cases first in `precedence.test.ts` (names start "AC-49", the AC that AC-58 cites for precedence). 2. States: Skeleton (pending), skeleton + `role="status"` `brief.generating`, EmptyState + Generate CTA, ErrorState + Retry (GET refetch for load error; POST for failed-without-brief), error banner above brief, stale banner below it, regenerating badge with disabled Regenerate (icon button named `brief.regenerate`). 3. Verdict: newest `usePrReviews` record with `kind = review` and `head_sha = prHeadSha` → `VerdictBanner` (verdict, score, findings count, blockers as in `ReviewRunAccordion.tsx:56`, `agentName`, no review cost) with provenance labels; else `brief.noReviewForHead`; summary = `brief.summary` or the review summary with its label. 4. `RunCostBadge` with brief cost/tokens + `brief.provenance.briefCost`, model, relative `generated_at`. 5. Sources list with i18n status/reason; `brief.degraded` + `brief.error.<code>` when `coverage.llm = failed`; `no_llm_key` links to Settings; shed tooltip (AC-67). 6. POST 429/503 → `notify.error` with `brief.error.rate_limited` / `brief.error.enqueue_failed`, other errors → `brief.error.internal`; the button re-enables.
- **Insights to read:** `client/INSIGHTS.md` › "findByRole(\"status\") returns the empty toast region"; › "Iterate severity levels from the contract, not from SEV".
- **Skills:** `frontend-architecture`, `react-best-practices`
- **Risk:** normal.
- **Acceptance:**
  - [T21.A1] cmd: typecheck client
  - [T21.A2] test: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard/PrBriefCard.test.tsx` :: "AC-49"
  - [T21.A3] test: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard/PrBriefCard.test.tsx` :: "AC-50"
  - [T21.A4] test: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard/PrBriefCard.test.tsx` :: "AC-60"
  - [T21.A5] test: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard/PrBriefCard.test.tsx` :: "AC-62"
  - [T21.A7] grep: `export function controlRow\(` in `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/helpers.ts` expect =1
  - [T21.A6] grep: `fetch\(` in `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/**/*.tsx` expect 0
- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard"` in `client`.

### T22 — Overview composition, IntentCard chips, PrDetailView wiring and Phase B runtime verification
- **Track:** ui · **Wave:** 8 · **Depends on:** T19, T20, T21
- **Goal:** Render the AC-45 order, hide `IntentCard` chips only while a brief has ≥1 risk, pass the PR head SHA, and verify the feature in the live app.
- **Covers:** AC-45, AC-52, AC-61, AC-64
- **Files owned:** modify: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/OverviewTab.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/IntentCard/IntentCard.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailView/PrDetailView.tsx`
- **Read-only context:** `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/OverviewTab.tsx:1-36`, `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/IntentCard/IntentCard.tsx:16-20,126-140`, `client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailView/PrDetailView.tsx:197`
- **Steps:** 1. `OverviewTab` reads `usePrBrief(prId)` once; order: `PrBriefCard`; row (Intent column = `IntentCard` + `RiskAreas` when a brief exists, then `BlastRadiusCard`); `ReviewFocus` full width when a brief exists; Description. `onNavigateRef = (href) => router.push(href)`. 2. `IntentCard` optional `hideRiskChips` (default false). 3. `PrDetailView` passes `prHeadSha={pr.head_sha}`. 4. A failing brief GET leaves the other cards rendered. 5. Runtime verification (T22.A8).
- **Insights to read:** `server/INSIGHTS.md` › "Merged \"intent layer\" was only Stage A+B: no route, so the UI showed \"Couldn't load the intent\"" — hook paths vs routes.
- **Skills:** `frontend-architecture`, `next-best-practices`
- **Risk:** normal.
- **Acceptance:**
  - [T22.A1] cmd: typecheck client
  - [T22.A2] test: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/OverviewTab.brief.test.tsx` :: "AC-45"
  - [T22.A3] test: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/OverviewTab.brief.test.tsx` :: "AC-61"
  - [T22.A4] cmd: unit client
  - [T22.A5] cmd: lint client
  - [T22.A6] cmd: contracts
  - [T22.A7] cmd: locked
  - [T22.A8] semantic: Phase B runtime verification in the live app with agent-browser (`pnpm db:migrate` done, API restarted), steps IN ORDER, each reported PASS/FAIL/UNVERIFIED; a `failed` generation NEVER satisfies steps 1-2: (1) success — Overview shows "Generate brief"; Generate → generating state → a `succeeded` brief with `coverage.llm = ok`, a non-empty summary, Risk areas and Review focus rendered, every shown ref resolving to a file of that PR; (2) cache reuse — reload the page: the same brief and the same `generated_at` render with no new `POST` and no new provider call; (3) navigation — an in-diff focus ref opens Files changed at the file with the line row `aria-current="location"` (sha equals the loaded diff revision), browser Back returns to Overview; an outside-diff ref opens the GitHub blob in a new tab, or renders as plain text when `sha`/`repoFullName` is null; (4) stale — after a PR head change the stale banner shows `head_changed`; Regenerate produces a new `succeeded` brief; (5) degraded — with the provider unavailable/no key, the card shows `brief.degraded` + the error code with the deterministic sources/risks/focus intact (`no_llm_key` links to Settings); (6) preserved — a FAILED regeneration over the good brief keeps it rendered with an error banner above it and the old `generated_at`. Without a real provider key the live-LLM part of steps 1-2 is UNVERIFIED and those steps run against the clearly labelled local fake-provider harness of T14.A9, reported as "fake provider" (risk: normal)
- **Verify (local, targeted):** `pnpm typecheck`; `pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab" "src/app/repos/[repoId]/pulls/[number]/_components/PrDetailView"` in `client`; then T22.A8 with agent-browser.

## Risks
- Paid-call count regresses (a retry sneaks in via adapter, SDK or JobRunner) — T5 locked test at the SDK seam, T13.A7, handler never throws (AC-31).
- A slow phase pushes the terminal write past 60 s — one `Deadline` through every phase with a reserved terminal margin (D6), T13.A8/T13.A11.
- Runtime verification passes on a failed generation or on fake output presented as live — ordered success-first steps in T14.A9/T22.A8, UNVERIFIED labelling, fake provider only in a labelled throwaway harness.
- Lease/CAS bugs let a stale worker overwrite a newer brief — D4 predicates in every UPDATE, T12.A5 review, lifecycle it-tests with aged timestamps.
- Shared helper move silently changes onboarding redaction — verbatim move, re-exports, onboarding locked tests unchanged (T3.A5).
- Dev DB without the migration shows a SQL toast — Gate A runtime step runs `pnpm db:migrate` first; masked 5xx messages.
- Locked tests unsatisfiable or environment-dependent (real keys in `server/.env`) — test-writer dry-run + `pnpm lint` before lock; all three providers faked.
- Deep-link scroll timing in jsdom vs browser — logic in a hook with a pure parser; the real scroll is proven in T22.A8.
- Cross-module coupling (`ProjectContextService`, `BlastService`) — confined to `wiring.ts` behind ports (D12); arch plan review confirms.

## Follow-ups
- e2e flow for AC-65 (`e2e/`, mock LLM, seeded brief: click ref → Back → Overview) — owner: main session after Phase B.
- Docs via `doc-writer`: `server/README.md` API map (`GET`/`POST /pulls/:id/brief`), `client/README.md` route/param map (`file`, `line`, `sha`).
- Manual real-provider quality check (spec Verification "quality").
- `red_check.py` TAG_RX for `NFR-n` (root INSIGHTS) so NFR-1 can be locked in a later feature.

## Delivery artifacts
Stored under `~/.claude/plans/pr-risk-brief/` (outside the repo, never committed); produced after `plan-verifier`, before any push.
- `pr-description.md` — PR description: goal, spec/plan links, the AC coverage summary, the R-n/D-n decisions incl. §Review decisions, runtime verification outcome (with every UNVERIFIED line repeated), known follow-ups.
- Rollback note for the T2 migration (forward-only; delete `json IS NULL` rows before restoring NOT NULL) inside `pr-description.md`.
- `cross-model-review.md` — cross-model review record: the ACTUAL reviewer model id as reported by the tool that ran it, the date, the scope reviewed, each finding with its disposition (fixed / rejected + reason). If no second model was available, the file says `UNVERIFIED — no cross-model review run`; findings or a model name are never invented.
- `verification-report.md` — final verification report: G5 results per wave (with reused results marked as reused), `acceptance.py` results for T1-T22, architecture-reviewer verdicts, the ordered T14.A9 and T22.A8 runtime steps with PASS/FAIL/UNVERIFIED and whether each ran against the live LLM or the labelled fake provider, and the `plan-verifier` verdict.
- `demo-checklist.md` — 1-3 min demo recording checklist: open a synced PR Overview → Generate → brief with summary, risks, focus and cost → reload (same brief, cache) → click an in-diff focus ref (Files changed, line marked) → Back → outside-diff ref (GitHub tab) → stale banner after a head change → Regenerate; degraded state shown only if it can be produced honestly (no key / fake provider, labelled as such on screen).

## Plan review record
- Architecture plan review: `architecture-reviewer` (plan mode) on model `claude-sonnet-5-5` — same model family as the orchestrator, so it is NOT a cross-model review. Verdict PASS_WITH_WARNINGS, 0 critical. Findings and resolution:
  - F1 — `wiring.ts` (T4) needs `listDocumentPaths` before T7 existed → T7 moved into Wave 0 between T3 and T4; T4 depends on T7; Waves table updated.
  - F2 — Wave-1 tasks gated on route/runner-level locked tests → T7 gated by its internal test (T7.A3); T11 by `brief-lifecycle-internal.test.ts` (T11.A2, T11.A6); T12 by NEW internal `brief-repository-internal.it.test.ts` (T12.A2, A3, A6, A8); the locked lifecycle AC-25/28/29/30 cases moved to T14 (T14.A12-A15), the locked AC-9 facts case and AC-32 generate case to T13 (T13.A12, A13).
  - F3 — `controlRow` had no implementing owner → T21 owns `OverviewTab/helpers.ts` for `controlRow` (Files owned, step 1, T21.A7); no T15 stub (no locked test imports it).
  - F4 — OpenRouter SDK default `maxRetries: 2` can exceed one transport request → T5 step 3 adds `Container.llmSingleShot` (no reviewer-core change); else recorded UNVERIFIED for openrouter (T5.A5, T13.A7, Open questions).
  - F5 — migration rollback → T2 step 4 + Delivery artifacts note.
  - F6 — shared-kernel purity → D1 sentence; T4.A5 grep extended to `_shared/redact.ts` and `_shared/untrusted.ts`.
- Cross-model review: UNVERIFIED — no other-family reviewer mechanism is available in this run; nothing is claimed beyond the same-family review above.

## Proposed extras (not planned)
- Remove the legacy `PrBrief`/`Risk` contracts and `brief.json` (Q-9 cleanup).
- MCP `get_pr_brief` tool (deferred P3).

## Open questions / assumptions
- R1-R13 defaults above — pending user confirmation at plan approval; none blocks implementation.
- OpenRouter transport retries (F4) — `OpenRouterProvider` (`reviewer-core/src/llm/openrouter.ts:51-56`) builds its SDK client with `maxRetries: 2` by default and ignores `transportRetries`; AC-13/AC-14's "one HTTP request per attempt" holds for openrouter only via T5's `Container.llmSingleShot` (SDK `maxRetries: 0`, no reviewer-core change) — default assumed: that factory is feasible; if not, openrouter is reported "one transport request: UNVERIFIED" and the locked tests cover openai/anthropic only.
- AC-17 "an unknown `kind` becomes `other`" is unreachable under the AC-16 strict enum (R3/D10) — default assumed: strict enum, unknown kind → `llm_schema`; a future spec revision should drop or reword that bullet. If the user prefers the bullet literally, the only change is D10 option (c) in `llm-schema.ts` (T4) plus one AC-16 test case.
- `client/src/vendor/ui/nav.ts` holds the Settings href used for the `no_llm_key` link — default assumed: link to that existing href, no new route.
