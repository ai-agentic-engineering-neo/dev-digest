# M3 — Intent Layer (spec + approved development plan)

> Status: approved 2026-11-30. Requirements R1–R7 are the spec; the rest is the implementation plan.
> UI counterpart: [client/specs/M3-intent-layer.md](../../client/specs/M3-intent-layer.md)


Branch: `feat/m3-intent-layer` from `origin/main` @ d2f6997 (plan was drafted at 41d97e5; origin/main since then touched only
client `pulls/[number]/page.tsx` (+2 lines), `server/src/modules/index.ts` (+2), `contracts/observability.ts` — re-read those before editing).
Modules: server, reviewer-core, client, e2e.

## Background
Leftovers found before M3 (all present at `origin/main` d2f6997, from the initial squashed snapshot; git history has no earlier
intent implementation to restore):
- `pr_intent` table in `db/schema/reviews.ts` (column `intent`, hence D-C).
- `upsertIntent` / `getIntent` in `reviews/repository/pull.repo.ts` and `reviews/repository.ts`, with no callers.
- Contract `Intent` in `contracts/brief.ts` with an `intent` field instead of `summary`.
- Feature id `review_intent` in `contracts/platform.ts`, with no consumer.
- `platform/model-router.ts`, imported nowhere (deleting it stays out of scope).

## User decisions (binding)
- D-A: Security-class findings (category `security`, kind `secret_leak`/`lethal_trifecta`) are NEVER dropped or collapsed by the scope filter.
- D-B: Out-of-scope "serious" = CRITICAL (any category) + WARNING with category `bug`. All out-of-scope serious findings are collapsed into
  exactly ONE kept signal (most severe, then highest confidence), with a note "+N more out-of-scope issue(s): title (file:line)…".
  Other out-of-scope WARNING and all out-of-scope SUGGESTION are dropped. In-scope or scope-missing findings are always kept.
- D-C: DB column `pr_intent.intent` stays; contract field is `summary` (mapped in repository). Migration is additive only.
- D-D: Default classifier model `openrouter` / `google/gemini-2.5-flash-lite` (structured_outputs on all endpoints, $0.10/$0.40 per 1M, checked 2026-11-30).

## Goal
Before a review starts, a cheap OpenRouter model derives a structured PR intent from PR text, linked GitHub sources and the file/hunk-header
list. Diff bodies are never sent to it. Intent is stored per PR + head SHA, shown on the Overview tab, passed to the reviewer. A deterministic
filter removes out-of-scope noise, serious problems still surface as one signal.

## Requirements (spec source)
R1 Classifier: separate cheap-model call via OpenRouter → Intent {summary, in_scope[], out_of_scope[], confidence, sources, missing_context}.
   Input: title+description, linked issue, linked plan/spec docs, changed files with hunk headers and +/- counts. NEVER diff bodies.
R2 Empty description → derive from title, file names, hunk headers; lower confidence. Ticket/plan/spec links in description must be fetched and
   added to sources. Unavailable link → missing_context + lower confidence, never invented.
R3 Persist per PR; stale when head SHA changed; user can re-derive. Auto-derive at review start if none.
R4 Intent injected into reviewer prompt; scope filter per D-A/D-B.
R5 UI Intent card on PR Overview before review results.
R6 Settings: classifier model chosen separately from main review model.
R7 Observability: prompt composition (part names, chars, token estimate), model, real tokens/cost, sources — no secrets, no diff content.
   Two separate calls visible in logs: intent classifier and main review.

## Data sources (code collects; model never asks)
| kind | source | fetch | cap |
|---|---|---|---|
| title, description | fresh GitHubClient.getPullRequest (DB body may be stale); offline → DB fallback, description status `unavailable` reason "offline" | REST | description 4,000 chars |
| linked_issue | GraphQL closingIssuesReferences(first:5); fallback domain regex close[sd]?/fix(e[sd])?/resolve[sd]? with #N or owner/repo#N → REST getIssue; plain github.com issue/PR URLs in body also fetched | GraphQL/REST | ≤3 issues, 4,000 chars each |
| spec / plan | same-repo github.com/<o>/<r>/blob/<ref>/<path>.md (ref from URL) and repo-relative *.md paths (at PR head SHA) via repos.getContent; kind=plan if path matches /plan/i else spec | REST | ≤5 docs, 8,000 each, 24,000 total |
| files | pr_files → path, +/- counts, `@@ … @@ <context>` via hunkHeadersFromPatch(patch) | DB | ≤200 files, ≤5 headers/file, 120 chars each |
| not fetched | any other host (Jira, Notion, Google Docs, other URLs), tree links, cross-repo blobs, issues/PRs in other repos (closing refs, `owner/repo#N`, URLs) | — | missing_context + source status unavailable, confidence drops |
Timeouts: 10 s per fetch, 20 s total. Refs logged without query string/fragment. No generic URL fetcher (SSRF avoidance).

## Call sequence
POST /pulls/:id/review → RunExecutor.loadDiff → IntentService.ensureForReview (once, fan-out runLog.step, failures caught: review continues
without intent, reason in Live Log) → if missing: GitHub fetches → reviewer-core buildIntentPrompt → classifyIntent → CALL 1 OpenRouter
(json_schema strict, requireParameters) → capIntent, finalConfidence, merge missing_context → upsert pr_intent(+trace); if exists: return + stale
flag → reviewPullRequest({..., intent, applyScopeFilter}) → CALL 2 main review (findings tagged scope) → groundFindings → applyScopeFilter →
score → save run_traces (incl. intent section) → completeAgentRun.

## Schema (server/src/db/schema/reviews.ts, one additive `pnpm db:generate`)
pr_intent adds: head_sha text NOT NULL DEFAULT '', confidence text NOT NULL DEFAULT 'low' + CHECK in ('high','medium','low'),
sources jsonb NOT NULL DEFAULT '[]', missing_context jsonb NOT NULL DEFAULT '[]', provider text, model text,
derived_at timestamptz NOT NULL DEFAULT now(), trace jsonb. Existing `intent` column = summary.
findings adds scope text nullable + CHECK (scope IS NULL OR scope IN ('in','out')).

## API (new module modules/intent, thin Zod routes with response schemas)
- GET /pulls/:id/intent → PrIntentResponse {intent: PrIntentRecord|null, stale, current_head_sha}; stale = intent.head_sha !== pull_requests.head_sha.
- POST /pulls/:id/intent body {force?} → PrIntentResponse. Synchronous. Same head_sha and no force → stored intent, no model call. Single-flight per prId.
- Errors: existing ConfigError / ExternalServiceError; no raw e.message in new code.

## Prompt builder + filter (reviewer-core, pure)
- src/intent/prompt.ts buildIntentPrompt(input: IntentInput): {messages, parts:{name,chars}[]}. IntentInput.files = {path, additions, deletions,
  hunkHeaders: string[]}[] — structural guarantee no diff body. All PR/issue/doc text via wrapUntrusted. Trusted system prompt: derive scope,
  never invent links, list what is missing.
- src/intent/hunk-headers.ts hunkHeadersFromPatch(patch): string[] — only `@@…@@ ctx` text, never +/- lines.
- src/intent/classify.ts classifyIntent({llm, model, input, sessionId?, maxRetries=1}) → {data, tokensIn, tokensOut, costUsd, attempts, parts, raw}.
- Output schema IntentClassification = types only; caps in server domain capIntent() (server/INSIGHTS).
- prompt.ts: PromptParts.intent? renders `## Derived intent` (wrapped) after PR description; trusted instruction: tag `scope` on every finding,
  report every defect at true severity, scope never lowers severity. Reword INJECTION_GUARD: intent is data, model only tags, engine decides
  what is shown; "never reduce or waive" stays. assembly.intent recorded in trace. Without intent → prompt byte-identical to today.
- src/review/scope-filter.ts applyScopeFilter(findings, {apply}) after grounding, before score, per D-A/D-B. Returns {kept, dropped, collapsed}.
  apply=false (intent stale, confidence low, or missing) → tag only.
- run.ts: ReviewInput.intent?, ReviewOutcome.scope; one event per dropped finding.
- llm/openrouter.ts: provider:{require_parameters:true} only when id==='openrouter' AND req.requireParameters (new optional StructuredRequest
  field; classifier opts in). NOT global. listModels sets structured_output from supported_parameters.

## UI
- OverviewTab: "PR brief" SectionLabel → IntentCard above the description (before review results). Shows quoted summary, IN SCOPE / OUT OF SCOPE,
  confidence Badge, Sources (kind, ref, status chip), missing-context warning, Stale badge ("derived for abc1234, head is def5678"),
  "Re-derive" Button (force when stored intent is fresh), empty state "Derived automatically when a review starts" + "Derive now",
  Skeleton/ErrorState.
- page.tsx onRunDone invalidates intentKeys.pr(prId). FindingCard: "Out of scope" Chip when scope==='out'.
- Settings: review_intent picker hides models with structured_output === false.

## Observability
- Classifier call record (pino `intent: classifier call`, Live Log `tool` line, pr_intent.trace as IntentCallTrace): call:'intent_classifier',
  provider, model, parts:[{name,chars,tokens_est}], tokens_in/out, real cost_usd, attempts, duration_ms, sources:[{kind,ref,status}], confidence.
- No prompt text/previews logged or stored. Refs stripped of query/fragment.
- Main review: pino line call:'main_review', provider, model, assembly slot char counts + token estimate, actual tokens and cost.
- Persisted log only keeps {t,kind,msg} → numbers in msg text.
- RunTrace.intent (nullish): {derived_at, head_sha, model, confidence, stale, reused, call?, scope_filter:{applied, dropped:[{title,file,line,severity}], collapsed}}.

## Constraints
- server/src/modules/intent/: domain.ts (parseDocLinks, capIntent, finalConfidence, isStale, sanitizeRef), ports.ts (IntentRepository,
  IntentGitHub = Pick<GitHubClient>, LlmFactory, ModelResolver, Logger), service.ts, repository.ts, routes.ts, module.ts, constants.ts,
  index.ts (makeIntentModule, types). Reviews imports only via ../intent/index.js. No new container.db use in reviews.
- Contracts: identical edits in both vendor/shared copies. Migration only via `cd server && pnpm db:generate`.
- Client: hooks in src/lib/hooks/intent.ts (intentKeys) not in index barrel; IntentCard in OverviewTab/_components/IntentCard/; strings in
  messages/en/brief.json; UI only from @devdigest/ui; no runtime imports from @devdigest/shared (local Record<IntentConfidence,…>).

## Steps (skill map in brackets)
S0 specs: server/specs/M3-intent-layer.md (Goal, Background/leftovers, Decisions incl. D-A..D-D, Data sources, API, Schema, Observability,
   Tests) + client/specs/M3-intent-layer.md (card, states, Settings filter, Out of scope). Format like M2-severity-counters.md.
S1 contracts both copies [zod, onion-architecture / frontend-ui-architecture]: brief.ts (IntentConfidence, IntentSourceKind, IntentSourceStatus,
   IntentSource{kind,ref,status,chars?,reason?}, Intent{summary,in_scope,out_of_scope,confidence,sources,missing_context}, IntentClassification);
   review-api.ts (PrIntentRecord = Intent.extend({pr_id, head_sha, provider, model, derived_at, trace: IntentCallTrace.nullish()}),
   PrIntentResponse, DeriveIntentInput); trace.ts (IntentCallTrace, PromptAssembly.intent, RunTrace.intent nullish); findings.ts
   (Finding.scope enum in/out nullish); adapters.ts (ModelInfo.structured_output nullish, StructuredRequest.requireParameters?);
   platform.ts + client/src/lib/feature-models.ts review_intent default per D-D. Update server/test/contracts.test.ts.
S2 schema + migration [postgresql-table-design, drizzle-orm-patterns, onion-architecture].
S3 reviewer-core intent prompt/hunk-headers/classify + exports [typescript-expert]. Test: fixture patch with `+secret`/`-old` lines → none in prompt.
S4 reviewer-core prompt intent slot, scope filter, guard rewording, run.ts [typescript-expert]. Update test/prompt.test.ts guard test (still asserts
   intentional/demo claims never descope). Snapshot: no intent → identical prompt.
S5 reviewer-core openrouter requireParameters opt-in + structured_output mapping.
S6 server GitHub: GitHubClient.getClosingIssues(repo,n), getRepoFile(repo,path,ref,maxBytes) → {content,truncated}|null in both adapters.ts copies,
   octokit.ts (octokit.graphql, rest.repos.getContent, timeout+retry), mocks.ts [onion-architecture].
S7 intent module domain/service/repository; delete dead upsertIntent/getIntent in reviews/repository/pull.repo.ts and reviews/repository.ts.
   Service: get, derive(ws, prId, {force, events?}), ensureForReview; refreshes pull_requests.body/head_sha via syncPullSnapshot when GitHub differs;
   resolveFeatureModel(…'review_intent'); classifyIntent with requireParameters; Tokenizer for estimates; single-flight per prId.
   finalConfidence: no description and no fetched doc → low; each unavailable source lowers one level. [onion-architecture, drizzle-orm-patterns]
S8 routes + modules/index.ts [onion-architecture, fastify-best-practices].
S9 wire into review run: ReviewService builds intent via makeIntentModule → ReviewRunExecutor; ensureForReview after loadDiff; runOneAgent passes
   intent + applyScopeFilter; trace.intent; pino call:'main_review'; insertFindings/findingRowToDto map scope. Trace saved before completeAgentRun.
S10 client hooks [frontend-ui-architecture, react-best-practices].
S11 IntentCard (+tests, helpers, styles), OverviewTab, page.tsx, FindingCard chip, SettingsModels filter, brief.json
   [frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library].
S12 seed pr_intent row for seeded PR #482 (one source unavailable) + e2e/specs/10-pr-intent.flow.json (no clicks that trigger model calls).

## Test plan
reviewer-core: intent-prompt (no diff body, all wrapped), scope-filter (D-A, D-B incl. WARNING/bug collapse), intent-classify (stub LLM),
prompt/run updates, openrouter body. server unit: intent-domain (link parsing, non-GitHub → missing, caps, confidence), intent-service (fakes,
offline fallback, unavailable link lowers confidence and is never invented, idempotent per SHA). server it: intent.it.test.ts (routes +
persistence), reviews.it.test.ts extended (two completeStructured calls in order intent→review, trace has intent.call, log has both call lines,
out-of-scope non-bug WARNING not persisted). client: IntentCard, helpers, Settings filter. e2e flow 10.
Docker for *.it (OrbStack: DOCKER_HOST, check 0 skipped).

## Out of scope
Smart Diff, Blast Radius, full PR Brief; fetching Jira/Notion/Google Docs/arbitrary URLs; fixing resolveLinkedIssue for PrDetail.linked_issue;
Intent section in RunTraceDrawer; intent cost in PR list total; deleting platform/model-router.ts; global require_parameters; background
re-derive on polling; intent on Findings tab.

## Risks
Injection via intent (mitigated by D-A, filter off at low/stale, missing scope = in, dropped findings in trace+log). Finding.scope changes Review
JSON schema for all agents incl. CI (nullish; run.test fixture without scope). Fork PR getContent at head SHA unverified → unavailable fallback.
syncPullSnapshot side effect on reviewed/needs-review status.

## Status / deviations
Implemented on `feat/m3-intent-layer`. Accepted deviations from the plan above:
- Guard rewording in the reviewer prompt changes every prompt: a review without intent equals the prompt with the intent slot omitted,
  not a byte-identical copy of the pre-M3 prompt.
- `ensureForReview` reports through Live Log `info`/`tool` lines, not `runLog.step`: the client shows a toast on `error` events, and a
  missing intent must not look like a failed run.
- `POST /pulls/:id/intent` body schema is `DeriveIntentInput.nullish()`, so an empty body is accepted.
- `tokens_est` per prompt part is the part's character share of the tokenizer count for the whole prompt.
- The e2e intent flow is flow number 11.
- The client's Re-derive always sends `force: true`.
- `MockSecretsProvider` was added to the skills and conventions `*.it.test.ts` setups.
- One `IntentService` per app: `intent/module.ts` memoises it per `Container` (WeakMap), the intent routes use it through
  `makeIntentModule`, the review executor through `intentForReview` (narrow `ReviewIntentPort` = `ensureForReview`). Concurrent
  `POST /pulls/:id/intent` and review start on one PR share one classifier call. `intent/index.ts` does not export `makeIntentModule`.
- Issues are read from the PR's own repo only (pr-self-review security finding: the PR author picks `owner/repo#N`, and the
  user's token would read private issues elsewhere). Cross-repo closing refs, keyword refs and URLs are listed as unavailable with
  reason `cross-repo link`. Only the first 20,000 chars of the description are scanned for links, and the link regexes are linear.
