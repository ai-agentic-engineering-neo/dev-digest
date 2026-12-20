# Development Plan: M3 Intent Layer

- Specs: [server](../../server/specs/M3-intent-layer.md), [client](../../client/specs/M3-intent-layer.md), [reviewer-core](../../reviewer-core/specs/M3-intent-layer.md)
- Packages: server, reviewer-core, client
- Status: approved 2026-11-29
- Decisions on the open questions (user, 2026-11-29 — "as recommended"):
  1. `review_intent` default model: `openrouter/openai/gpt-4.1-mini` (non-reasoning).
  2. Cross-repo issues: ~~same owner only~~ — changed 2026-11-29 after PR
     self-review (`security/cross-repo-issue-fetch`): only the PR's own
     repository is fetched; a same-owner ref may point at a private repo, so it
     is recorded `fetched: false`, note `other repository`.
  3. Classification cost is **not** added to the PR list `total_cost_usd` in this milestone.
  4. Plan/spec files changed in the PR but not linked in the body are ignored (they are in the diff).
  5. The Intent card lives on the Overview tab.
  6. External doc links (Notion, Google Docs, …) are recorded only, never passed to the model.
- Accepted deviations after plan verification (user, 2026-11-29):
  7. A missing LLM key (`NotConfiguredError`) and a failure inside `prepare` (before
     a classification attempt, e.g. a DB read) store **no** `failed` record: the review
     still runs without intent and the run log says why, but no backoff starts, so the
     intent is derived as soon as a key is configured. The DoD item "stores
     `status: failed`" applies to classification (LLM call) failures only.
  8. The route tests for 200 / 404 live in `server/test/intent.it.test.ts` (they need
     Postgres for `getContext`); `routes-smoke.test.ts` covers only the 422 on a bad id.

## Goal and definition of done

Before the first agent of a review runs, the server derives the PR's intent
(why the change exists, what is in and out of scope, change type) from the PR
title, body, linked GitHub issues, linked same-repo plan/spec docs and indirect
signals, with one call to the cheap `review_intent` feature model per input
hash. Every agent run of the review gets the intent as a fenced, capped prompt
section; the trace shows it; the PR page shows it in an Intent card with
sources, confidence and Recompute. A failure in the intent step never blocks
the review.

- [ ] Two reviews of an unchanged PR call the `review_intent` model once; a change to the title, body, a linked doc, the commit list or the chosen model causes exactly one new call.
- [ ] A review with N agents classifies at most once and every agent's prompt and trace contain the same intent block.
- [ ] A PR body linking `docs/plans/x.md` (or a same-repo blob URL) gets that file fetched at the head SHA and included; the record lists it as a `doc` source, `fetched: true`, confidence `explicit`.
- [ ] A link to another host or another repository is recorded with `fetched: false` and never requested.
- [ ] A PR with no body and no links gets an intent with confidence `weak` built from title, branch, commits and paths.
- [ ] An LLM or GitHub failure in the intent step leaves the review running to completion without an intent block, logs the reason, and stores `status: failed`.
- [ ] `GET /pulls/:id/intent` makes no LLM or GitHub call; `POST /pulls/:id/intent/recompute` always makes one call and returns the new record.
- [ ] The `review_intent` model selected in Settings is the one called.
- [ ] With no `intent`, `assemblePrompt` output is unchanged; with one, the section sits after the PR description and before skills, inside one `pr-intent` untrusted fence, capped at 2 000 chars.
- [ ] Findings are still grounded on diff lines only.
- [ ] The Overview tab shows the Intent card (ready / empty / failed / stale states, Recompute); the trace drawer shows the intent block and row; older traces render unchanged.

## Context found

- `pr_intent` table exists, empty, never written — `server/src/db/schema/reviews.ts:64` (pr_id PK, intent, in_scope, out_of_scope).
- Dead intent code in the reviews module: `upsertIntent`/`getIntent` — `server/src/modules/reviews/repository/pull.repo.ts:14`, `server/src/modules/reviews/repository.ts:124`. No caller (`git grep upsertIntent`).
- `Intent` contract — `server/src/vendor/shared/contracts/brief.ts:9` (also composed into `PrBrief`, so it stays unchanged); unused `PrIntentRecord` — `server/src/vendor/shared/contracts/review-api.ts:60`.
- Feature model `review_intent` already registered (`openai`/`gpt-4.1`) — `server/src/vendor/shared/contracts/platform.ts:16,51`; Settings UI already renders every `FEATURE_MODELS` entry — `client/src/app/settings/[section]/_components/SettingsView/_components/SettingsModels/SettingsModels.tsx:9` (and always saves provider `openrouter`).
- Feature model resolution — `server/src/modules/settings/feature-models.ts` (`resolveFeatureModel`); conventions wiring to copy — `server/src/platform/container.ts:172-184`.
- One-call structured feature pattern — `server/src/modules/conventions/service.ts` (`extract`), `domain.ts:186` (`buildExtractionMessages` with `wrapUntrusted`), `constants.ts`.
- Review pre-work and agent loop — `server/src/modules/reviews/run-executor.ts:138` (diff ready), `:243` (`reviewPullRequest` call), `:304` (trace `prompt_assembly`), `:501` (`traceFromBuffer`). `ReviewPull` lacks `branch` — `server/src/modules/reviews/ports.ts:24`.
- GitHub adapter: `getPullRequest` + a weak single-ref `resolveLinkedIssue` (`/(?:closes|fixes|resolves)?\s*#(\d+)/i`, bare `#N`, no PR check) — `server/src/adapters/github/octokit.ts:98,134`; `getIssue` — `:358`. Port — `server/src/vendor/shared/adapters.ts:154`. Mock — `server/src/adapters/mocks.ts:130`.
- Stored PR data the intent reads: `pull_requests.title/body/branch/head_sha/updated_at`, `pr_files`, `pr_commits` — `server/src/db/schema/pulls.ts`; read through `PullsRepository.getById` and `filesAndCommits` (`server/src/modules/pulls/ports.ts:33`).
- Contained clone read — `server/src/platform/contained-read.ts` (`readContainedFile`); reads the working tree (default branch), not the PR head.
- Prompt assembly — `reviewer-core/src/prompt.ts:108` (`assemblePrompt`), `:140` (skills section), `:160` (`PromptAssembly`); `INJECTION_GUARD` already names "derived intent/scope" as untrusted. Input type — `reviewer-core/src/review/run.ts:45`.
- Trace contracts — `server/src/vendor/shared/contracts/trace.ts:39` (`PromptAssembly`), `:79` (`RunTrace`). Trace UI — `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/_components/TraceBody/TraceBody.tsx:74`, colours in `RunTraceDrawer/constants.ts`.
- PR Overview tab — `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/OverviewTab.tsx` (hardcoded "Description"); used at `page.tsx:161`. Run refresh — `client/src/lib/hooks/reviews.ts:59` (`invalidatePrRuns`).
- Both `@devdigest/shared` copies are currently identical (`diff -r` empty on 2026-11-29).
- INSIGHTS that shape this plan:
  - `server/INSIGHTS.md` 2026-11-28: OpenRouter strict `json_schema` with reasoning models fails on Zod bounds → `IntentClassification` is bound-free, clamping in `domain.ts`, default model non-reasoning.
  - `server/INSIGHTS.md` 2026-11-28: `pnpm db:generate` prompts when a change drops and adds columns → migration is add-only.
  - `server/INSIGHTS.md` 2026-11-28: a `.default()` contract field becomes required in `z.infer` → typed literals in tests (traces, `RunTrace`) need the new fields or must use `.nullish()`; new trace fields are `.nullish()`.
  - `server/INSIGHTS.md` 2026-11-26: adapters built from secrets are injected as resolvers (`() => container.github()`, `(p) => container.llm(p)`).
  - `server/INSIGHTS.md` 2026-11-26: a type shared by `domain.ts` and `ports.ts` is declared in `domain.ts`.
  - `server/INSIGHTS.md` 2026-11-28: cross-module reads go through ports, not joins → intent reads PRs through a port wired to `container.pullStore`.
  - `server/INSIGHTS.md` 2026-11-28: route validation failures answer 422.
  - `server/INSIGHTS.md` 2026-11-27: unit tests calling `buildApp` without a `db` stub run the reaper on the dev DB → route tests give a stub `db` or follow the existing smoke-test setup.
  - `server/INSIGHTS.md` 2026-11-28: a `:batch` model id cannot be called synchronously → do not pick one as default.
  - `reviewer-core/INSIGHTS.md` 2026-11-22: `deepseek-v4-flash` self-selects reasoning and once ran 20 minutes → the intent call has `timeoutMs` and is not the default model.
  - `reviewer-core/INSIGHTS.md` 2026-11-26: tests use `test/stubs.ts`, never server mocks.
  - `client/INSIGHTS.md` 2026-11-28: component tests use `renderWithProviders` + `mockApi`; query keys only in `query-keys.ts`; a mutation rendering its own error sets `meta: { errorUi: "inline" }` and uses `mutate(vars, { onSuccess })`.
  - `client/INSIGHTS.md` 2026-11-28: no literal `<…>` in `messages/en` strings (ICU).
  - `client/INSIGHTS.md` 2026-11-22: vitest path filters with `[repoId]` match nothing → filter by name fragment.
- Docs vs code disagreements:
  - `server/AGENTS.md` says a milestone feature "should not edit other modules"; the intent must enter the review run, so the reviews module changes (one port, the executor step, wiring) and loses its dead `pr_intent` code. Recorded here; the change is the minimum through a port.
  - `FEATURE_MODELS` comment says defaults "mirror each module's constants"; no intent module exists yet, so the new default is defined here.

## Affected packages and modules

| Package | Module / route / page | New or changed | Spec |
|---|---|---|---|
| server | `src/vendor/shared` (trace, review-api, platform, adapters) | changed | server |
| server | `src/db/schema/reviews.ts` `pr_intent` + migration | changed | server |
| server | `src/adapters/github/octokit.ts`, `src/adapters/mocks.ts` | changed | server |
| server | `src/modules/intent/` | new | server |
| server | `GET /pulls/:id/intent`, `POST /pulls/:id/intent/recompute` | new | server |
| server | `src/modules/reviews/` (ports, run-executor, routes, repository) | changed | server |
| server | `src/platform/container.ts`, `src/modules/index.ts` | changed | server |
| reviewer-core | `src/prompt.ts`, `src/review/run.ts`, `src/index.ts` | changed | reviewer-core |
| client | `src/vendor/shared` (mirror) | changed | client |
| client | `src/lib/hooks/intent.ts`, `query-keys.ts`, `reviews.ts` | new / changed | client |
| client | PR detail `_components/IntentCard`, `OverviewTab`, `RunTraceDrawer`, `page.tsx` | new / changed | client |
| client | `messages/en/intent.json`, `runs.json`, `prReview.json` | new / changed | client |

## Constraints applied

- Spec first — root `AGENTS.md` — three specs `M3-intent-layer.md` written, indexed as `draft`.
- One Zod schema per contract, both copies identical — root `AGENTS.md`, `zod` — S1 edits server copy and mirrors it byte-for-byte; S1 check runs `diff -r`.
- Migrations generated, never hand-edited; add-only — `server/AGENTS.md`, `server/INSIGHTS.md` — S2.
- New behaviour is a module; services take ports; rows stop at the repository; no `tx` in ports — `onion-architecture`, `drizzle-orm-patterns` — `modules/intent` with domain/ports/service/repository/routes/index; reviews consumes it through an `IntentSource` port typed only by shared contracts (no import of intent internals).
- A module writes only its own tables — `onion-architecture` — `pr_intent` moves to the intent module; the dead reviews-repo methods are deleted (S8).
- `domain.ts` is pure: no clock, no `node:crypto` (ring 0) — `onion-architecture` — hashing (`node:crypto` `createHash('sha256')`, allowed in ring 1, not an IO builtin) and `new Date()` live in `service.ts`.
- Secrets-backed adapters as resolvers — `server/INSIGHTS.md`, `onion-architecture` — `github: () => container.github()`, `llm: (p) => container.llm(p)`.
- Thin routes, schemas in route options, no body parsing in handlers; a possibly-absent body uses `z.preprocess` — `fastify-best-practices`, `server/INSIGHTS.md` — recompute declares no body schema at all.
- Named errors only — `onion-architecture` — `NotFoundError`, `NotConfiguredError`, and the existing `ExternalServiceError` (`server/src/platform/errors.ts:42`, 502, code `external_service_error`) with `details: { reason: 'intent_failed' }` for a failed recompute. No new error class.
- Untrusted content only through `wrapUntrusted`; no keyword denylists; no tools in the extraction call; output schema-validated — root `AGENTS.md`, `security`, OWASP LLM01 — every source fenced in the classification prompt; the review prompt fences the intent; `NON_TICKET_PREFIXES` is a false-positive filter for ticket-key regex, not an injection filter (documented in its comment).
- SSRF: never fetch an arbitrary URL — `security`, OWASP SSRF cheat sheet — only same-repo paths through the GitHub contents API (fixed host, owner/repo from our DB) or `readContainedFile`; no URL from the body is ever passed to an HTTP client.
- Grounding gate and `INJECTION_GUARD` untouched — `reviewer-core/AGENTS.md` — the intent is a prompt slot only; S5 test proves an ungrounded finding is still dropped.
- An omitted slot leaves no trace — `reviewer-core/AGENTS.md` — S5 test asserts equality with the pre-change output.
- reviewer-core purity — no clock/env/fs — `formatIntent` is a pure string function.
- Client data flow `page → hook → api.ts`; no `fetch`/`useQuery` in components; strings in `messages/en`; UI from the barrel — `client/AGENTS.md`, `frontend-architecture` — S10–S12.
- `.tsx` is a view — `frontend-architecture` — constants/helpers/styles in sibling files; editing `OverviewTab` moves its hardcoded "Description" to a message key (line touched).
- Source links: only render `https://github.com/` URLs — `security` (validate URLs before `href`) — `isSafeSourceUrl` in `IntentCard/helpers.ts`, even though the server builds them.
- Tests typological, LLM/GitHub mocked — root `AGENTS.md`, `TESTING.md` — `MockLLMProvider.structuredBySchema.IntentClassification`, `MockGitHubClient` fixtures; DB test is `*.it.test.ts`.

## Steps

### S1. Contracts (both copies) and the GitHub port

- Package / layer: server (shared contracts), mirrored to client
- Files: `server/src/vendor/shared/contracts/review-api.ts`, `contracts/trace.ts`, `contracts/platform.ts`, `adapters.ts`; the same four files under `client/src/vendor/shared/`.
- Do:
  - `review-api.ts`: add `IntentConfidence = z.enum(['explicit','inferred','weak'])`, `IntentChangeType = z.enum(['feature','bugfix','refactor','chore','docs','test','perf','security','unknown'])`, `IntentStatus = z.enum(['ready','failed'])`, `IntentSourceKind = z.enum(['pr_title','pr_body','branch','commits','paths','issue','ticket','doc','external_link'])`, `IntentSource = z.object({ kind, label: string, url: string.nullable(), ref: string.nullable(), fetched: boolean, chars: int, note: string.nullable() })`. Redefine `PrIntentRecord = Intent.extend({ pr_id, status, change_type, confidence, sources: IntentSource[], input_hash, head_sha: nullable, provider: nullable, model: nullable, tokens_in: int, tokens_out: int, cost_usd: number.nullable(), total_cost_usd: number, error: nullable, created_at: string })`. Add `PrIntentResponse = z.object({ intent: PrIntentRecord.nullable(), stale: z.boolean() })`. Add `IntentClassification = z.object({ intent: z.string(), in_scope: z.array(z.string()), out_of_scope: z.array(z.string()), change_type: IntentChangeType, unclear: z.boolean() })` — **no `.min/.max`** (comment cites `server/INSIGHTS.md`).
  - `trace.ts`: `PromptAssembly.intent: z.string().nullish()`; `RunIntentTrace = z.object({ status: z.enum(['used','absent','failed']), confidence: IntentConfidence.nullish(), change_type: nullish, cached: z.boolean(), input_hash: nullish, provider: nullish, model: nullish, tokens_in: int, tokens_out: int, cost_usd: number.nullish(), sources_used: z.array(z.string()), note: z.string().nullish() })`; `RunTrace.intent: RunIntentTrace.nullish()`. To avoid a circular import, define the two enums `trace.ts` needs where both files can import them (put `IntentConfidence`/`IntentChangeType` in `trace.ts` or a tiny `contracts/intent.ts` re-exported by the barrel; pick one and keep `index.ts` exports complete).
  - `platform.ts`: `review_intent` → `defaultProvider: 'openrouter'`, `defaultModel: 'openai/gpt-4.1-mini'`, description "Derives a PR’s motivation and scope (cheap model) before review."
  - `adapters.ts`: `IssueRef { owner: string; name: string; number: number }`; `GitHubClient.listClosingIssues(repo: RepoRef, n: number): Promise<IssueRef[]>`; `GitHubClient.getFileContent(repo: RepoRef, path: string, ref: string, maxBytes: number): Promise<string | null>`; `IssueMeta.is_pull_request: z.boolean().optional()` (in `platform.ts`, where `IssueMeta` lives).
  - Fix every typed literal that breaks (`RunTrace` literals in server tests, `MockGitHubClient` stubs come in S3).
- Skills: zod, typescript-expert
- Depends on: —
- Check: `diff -r server/src/vendor/shared client/src/vendor/shared` (empty) · `cd reviewer-core && npm run typecheck` · `cd client && pnpm typecheck` (server typecheck passes after S3)

### S2. Schema: extend `pr_intent`, generate the migration

- Package / layer: server / db
- Files: `server/src/db/schema/reviews.ts`, `server/src/db/migrations/0018_*.sql` + `meta/` (generated)
- Do: add to `prIntent`: `status` text enum `['ready','failed']` notNull default `'ready'`; `changeType` text enum (the 9 values) notNull default `'unknown'`; `confidence` text enum `['explicit','inferred','weak']` notNull default `'weak'`; `sources` jsonb `$type<IntentSource[]>()` notNull default `'[]'::jsonb`; `inputHash` text notNull default `''`; `headSha` text; `provider` text; `model` text; `tokensIn`/`tokensOut` integer notNull default 0; `costUsd` doublePrecision; `totalCostUsd` doublePrecision notNull default 0; `error` text; `createdAt` via `now()` from `./_shared`. Add-only (no drop/rename). Comment block above the table naming the owner (`modules/intent`). Run `pnpm db:generate`; read the SQL to confirm only `ADD COLUMN`.
- Skills: drizzle-orm-patterns, postgresql-table-design, typescript-expert
- Depends on: S1 (type of `sources`)
- Check: `cd server && pnpm db:generate && pnpm typecheck` (typecheck may wait for S3) · inspect the new SQL file

### S3. GitHub adapter: closing issues, file content, PR flag

- Package / layer: server / adapters
- Files: `server/src/adapters/github/octokit.ts`, `server/src/adapters/mocks.ts`, `server/test/adapters.test.ts`
- Do:
  - `listClosingIssues`: `octokit.graphql` query `repository(owner,name){ pullRequest(number){ closingIssuesReferences(first: 10){ nodes { number repository { name owner { login } } } } } }`, wrapped in `withRetry(withTimeout(…))`, mapped to `IssueRef[]`. Throws on error (the service decides the fallback).
  - `getFileContent`: `repos.getContent({ owner, repo, path, ref })`; return `null` on 404, array (directory), `type !== 'file'` (symlink/submodule), `size > maxBytes`, missing `content`; decode base64 to utf8. Path and ref are passed as Octokit parameters (URL-encoded by Octokit), never concatenated into a URL.
  - `getIssue`: set `is_pull_request: Boolean(res.data.pull_request)`.
  - Leave `resolveLinkedIssue` as is (PR detail keeps its behaviour; the intent module does its own parsing).
  - `MockGitHubClient`: `closingIssues: IssueRef[]`, `files: Record<string, string>` keyed `ref:path`, `issues: Record<number, IssueMeta>`, and a `calls` log so tests can assert "never requested".
  - Tests: `getFileContent` returns null for a directory and for an oversize file (stub Octokit like the existing adapter tests do); `getIssue` flag.
- Skills: onion-architecture, typescript-expert, security
- Depends on: S1
- Check: `cd server && pnpm typecheck && pnpm exec vitest run test/adapters.test.ts`

### S4. Intent domain (pure rules)

- Package / layer: server / domain
- Files: `server/src/modules/intent/constants.ts` (new), `server/src/modules/intent/domain.ts` (new), `server/test/intent-domain.test.ts` (new)
- Do:
  - `constants.ts`: every cap from the server spec table (`MAX_TITLE_CHARS=300`, `MAX_BODY_CHARS=4000`, `MAX_BRANCH_CHARS=200`, `MAX_COMMITS=30`, `MAX_COMMIT_CHARS=300`, `MAX_PATHS=200`, `MAX_ISSUES=5`, `MAX_ISSUE_CHARS=3000`, `MAX_TICKETS=5`, `MAX_DOCS=3`, `MAX_DOC_BYTES=65536`, `MAX_DOC_CHARS=8000`, `MAX_EXTERNAL_LINKS=5`, `MAX_INPUT_CHARS=24000`, `MIN_BODY_CHARS=80`, `DOC_EXTENSIONS=['.md','.mdx','.txt']`, `NON_TICKET_PREFIXES`, `FAILURE_BACKOFF_MS=600000`, `CLASSIFY_TIMEOUT_MS=30000`, `CLASSIFY_MAX_RETRIES=1`, `CLASSIFY_TEMPERATURE=0.1`, `CLASSIFY_MAX_TOKENS=2000`, `SCHEMA_NAME='IntentClassification'`, `PROMPT_VERSION='intent-v1'`, clamp limits `MAX_INTENT_TEXT=600`, `MAX_SCOPE_ITEMS=8`, `MAX_SCOPE_ITEM_CHARS=200`), and `INTENT_SYSTEM_PROMPT` (text in the server spec, "Classification prompt").
  - `domain.ts` (pure, no clock): types `GatherInput` (title, body, branch, commits, files, repo `{owner,name}`), `ParsedRefs` (`issues: IssueRef[]`, `tickets: string[]`, `docs: DocLink[]`, `external: string[]`), `FetchedSource`, `ClassificationInput`. Functions: `stripBodyNoise(body)` (remove `<!-- … -->`, collapse whitespace); `parseIssueRefs(body, repo)` (closing keywords incl. -s/-d forms, bare `#N`, `owner/repo#N`, `https://github.com/o/r/issues/N`; dedupe; same-owner filter flag left to the service via a parameter); `parseTicketKeys(texts)`; `parseDocLinks(body, repo, branch)` → `{ docs: DocLink[]; external: string[] }` where `DocLink = { path, ref: 'head' | string, url }` (relative paths from markdown links and bare backticked paths; `https://github.com/<owner>/<repo>/blob/<ref>/<path>` case-insensitive owner/repo match; reject `..`, leading `/`, `\`, `%2e`/`%2f`, NUL, non-text extension; ref equal to `branch` → `'head'`; the `url` is rebuilt from validated parts as `https://github.com/${owner}/${name}/blob/${ref}/${path}`, never the raw string); `fitToBudget(sources, MAX_INPUT_CHARS)` (cut order: paths, commits, issues, docs; title and body head kept); `renderClassificationMessages(input)` (system = `INTENT_SYSTEM_PROMPT`; user = trusted heading + `wrapUntrusted(kind, text)` per source in the order docs, issues, body, title, branch, commits, paths, tickets — import `wrapUntrusted` from `@devdigest/reviewer-core` like `conventions/domain.ts`); `deriveConfidence(sources, unclear)`; `clampClassification(out)`; `isStale(record, pull)`; `toRecord(...)` if useful.
  - Tests per the server spec "Tests" list for `intent-domain.test.ts`.
- Skills: onion-architecture, typescript-expert, security
- Depends on: S1
- Check: `cd server && pnpm exec vitest run test/intent-domain.test.ts && pnpm deps:validate`

### S5. reviewer-core: the intent prompt slot

- Package / layer: reviewer-core / prompt
- Files: `reviewer-core/src/prompt.ts`, `reviewer-core/src/review/run.ts`, `reviewer-core/src/index.ts`, `reviewer-core/test/prompt.test.ts`, `reviewer-core/test/run.test.ts`
- Do: `IntentPromptInput { summary; inScope: string[]; outOfScope: string[]; changeType: string; confidence: 'explicit'|'inferred'|'weak' }`; `MAX_INTENT_CHARS = 2000`; `formatIntent(intent): string` returning the section from the reviewer-core spec (trusted framing, extra line for `weak`, then `wrapUntrusted('pr-intent', content.slice(0, MAX_INTENT_CHARS))`). `PromptParts.intent?`; in `assemblePrompt` push it right after the PR description and before `## Skills / rules`; `assembly.intent = section ?? null`. `ReviewInput.intent?` forwarded into `promptParts` in `run.ts`. Export `formatIntent`, `IntentPromptInput`. Do not touch `INJECTION_GUARD` or `grounding.ts`.
- Skills: onion-architecture, typescript-expert, security
- Depends on: S1 (`PromptAssembly.intent`)
- Check: `cd reviewer-core && npm test && npm run typecheck`

### S6. Intent ports, repository and service

- Package / layer: server / application + infrastructure
- Files: `server/src/modules/intent/ports.ts`, `repository.ts`, `service.ts`, `index.ts` (all new), `server/test/intent-service.test.ts` (new), `server/test/intent.it.test.ts` (new)
- Do:
  - `ports.ts`: `IntentStore { get(prId): Promise<PrIntentRecord | undefined>; save(record: NewIntentRecord): Promise<PrIntentRecord> }` where `save` upserts and adds the call's cost to `total_cost_usd` in the same statement (`total_cost_usd = pr_intent.total_cost_usd + excluded.cost_usd`, null treated as 0); `IntentPullSource { getById(workspaceId, id): Promise<IntentPull | undefined>; filesAndCommits(prId): Promise<{ files; commits }> }` (`IntentPull` = id, repoId, number, title, body, branch, headSha, updatedAt; `StoredPull` satisfies it); `IntentRepoLookup` (owner, name, clone_path); `IntentGitHub = Pick<GitHubClient, 'getIssue' | 'listClosingIssues' | 'getFileContent'>` + `GitHubResolver = () => Promise<IntentGitHub>`; `CloneFileReader`; `LlmResolver`; `FeatureModelResolver = (workspaceId) => Promise<FeatureModelChoice>`; `Logger` (info/warn).
  - `repository.ts`: `IntentRepository implements IntentStore`; private row → `PrIntentRecord` mapper (`created_at` ISO). Only file importing `drizzle-orm`/schema.
  - `service.ts` `IntentService`:
    - `get(workspaceId, prId): Promise<PrIntentResponse>` — 404 when the PR is missing; `stale` from `isStale`.
    - `forReview(workspaceId, prId): Promise<IntentForReview>` — `IntentForReview = { record: PrIntentRecord | null; cached: boolean; note: string }`; never throws (catch-all → `failed` record saved best-effort, `note` = reason). Implements call-sequence steps 3.1–3.6 of the server spec; single-flight `Map<string, Promise<…>>` keyed `${prId}:${hash}`, entry removed in `finally`.
    - `recompute(workspaceId, prId): Promise<PrIntentResponse>` — gathers, always classifies; on failure saves `failed` and throws `ExternalServiceError(message, { reason: 'intent_failed' })` (502); a `NotConfiguredError` from the LLM resolver is rethrown unchanged.
    - private `gather(pull, repo)`: DB reads, then GitHub: `listClosingIssues` (catch → regex only, add a `note`), union with `parseIssueRefs`, cap `MAX_ISSUES`, fetch with `getIssue` (drop `is_pull_request`), cross-repo refs fetched only when `owner` equals the PR repo owner (else `fetched: false`, note `other owner`); docs via `getFileContent(repo, path, ref === 'head' ? pull.headSha : ref, MAX_DOC_BYTES)`; no GitHub client (resolver throws `NotConfiguredError`) → docs via `readClone(repo.clone_path, path)` with `ref: 'clone'` and issues `fetched: false`; tickets and external links recorded only.
    - `hash(input)` with `node:crypto` sha256 over `PROMPT_VERSION|provider|model|rendered user message`.
    - Logs per the spec "Logging and cost" (kinds and counts, never content).
  - `index.ts`: export `type IntentForReview` only if another module needs it (reviews uses shared contracts, so likely just a doc comment like conventions).
  - Tests: `intent-service.test.ts` per the server spec list (in-memory `IntentStore`, `MockLLMProvider({ structuredBySchema: { IntentClassification: … } })`, `MockGitHubClient`); count LLM calls with a spy. `intent.it.test.ts`: round-trip of every column and `total_cost_usd` accumulation (testcontainers helper `test/helpers/pg.ts`).
- Skills: onion-architecture, typescript-expert, drizzle-orm-patterns, zod, security
- Depends on: S2, S3, S4
- Check: `cd server && pnpm exec vitest run test/intent-service.test.ts && pnpm deps:validate && pnpm typecheck` · `pnpm exec vitest run test/intent.it.test.ts` (Docker)

### S7. Intent routes and wiring

- Package / layer: server / routes + composition root
- Files: `server/src/modules/intent/routes.ts` (new), `server/src/platform/container.ts`, `server/src/modules/index.ts`, `server/test/routes-smoke.test.ts`
- Do: `container.intentService` getter (lazy, like `conventionsService`): `store: new IntentRepository(this.db)`, `pulls: this.pullStore`, `repos: this.repoStore`, `github: () => this.github()`, `readClone: (root, rel) => readContainedFile(root, rel, { maxBytes: MAX_DOC_BYTES })`, `llm: (p) => this.llm(p)`, `model: (ws) => resolveFeatureModel(new SettingsRepository(this.db), ws, 'review_intent')`, `log` from a pino child or passed per call (match how conventions/pulls get a logger; if the container has no logger, accept an optional `Logger` argument on `forReview`/`recompute` from the route/executor). Routes: `GET /pulls/:id/intent` (`params: IdParams`, `response: { 200: PrIntentResponse }`), `POST /pulls/:id/intent/recompute` (`params: IdParams`, no body schema, `response: { 200: PrIntentResponse }`, `config: { rateLimit: { max: 6, timeWindow: '1 minute' } }`); each handler: `getContext`, one service call. Register in `modules/index.ts`.
- Skills: onion-architecture, typescript-expert, fastify-best-practices
- Depends on: S6
- Check: `cd server && pnpm exec vitest run test/routes-smoke.test.ts && pnpm deps:validate && pnpm typecheck` · the manual greps from the `onion-architecture` skill ("What the checker cannot see") print nothing new

### S8. Review run: intent pre-work step, prompt slot, trace

- Package / layer: server / reviews module
- Files: `server/src/modules/reviews/ports.ts`, `run-executor.ts`, `routes.ts`, `domain.ts` (log-line helpers), `repository.ts`, `repository/pull.repo.ts`, `server/test/reviews-intent.test.ts` (new); existing reviews tests that build the executor deps
- Do:
  - `ports.ts`: `ReviewPull.branch: string`; `IntentSource = (workspaceId: string, prId: string) => Promise<{ record: PrIntentRecord | null; cached: boolean; note: string }>` (shared contract types only — no import from `modules/intent`); add `intent?: IntentSource` to `RunExecutorDeps` (optional so existing tests compile; absent → no step).
  - `run-executor.ts`: after "Diff ready" (line ~138) and before the agent loop, `runLog.step('Deriving PR intent', () => this.deps.intent(workspaceId, pull.id), { kind: 'tool' })` inside try/catch (a throw becomes "no intent"); one `runLog.info` line via a `domain.ts` helper `intentLogLine(result)`. Build `IntentPromptInput` once (`toIntentPrompt(record)` in `domain.ts`) when `record?.status === 'ready'`; pass `...(intentPrompt ? { intent: intentPrompt } : {})` into `reviewPullRequest`; set `trace.intent` (`RunIntentTrace`, via a `domain.ts` helper) on the success trace; `traceFromBuffer` sets `prompt_assembly.intent: null` and `intent` from the pre-work result when available (pass it through) else null. Cancellation check before the intent step is not needed (no run-specific signal); the step is bounded by the service timeouts.
  - `routes.ts`: `intent: (ws, prId) => container.intentService.forReview(ws, prId, req.log?)` — wire without `req` capture at plugin level (pass logger through `executeRuns`' existing `logger` if the service accepts one).
  - Delete `upsertIntent`/`getIntent` from `reviews/repository.ts` and `repository/pull.repo.ts` (and the `Intent` import); update the file comments ("Owns `reviews`, `findings`" — drop `pr_intent`).
  - Tests: `reviews-intent.test.ts` — two agents, a fake `IntentSource` returning a ready record → both `reviewPullRequest` prompts (via `MockLLMProvider` captured messages) contain `pr-intent`, both traces have `intent.status === 'used'`, the source is called once; a throwing source → run `done`, no `pr-intent` in the prompt, trace `intent.status === 'failed'` or `absent` with the note.
- Skills: onion-architecture, typescript-expert, fastify-best-practices, security
- Depends on: S5, S7
- Check: `cd server && pnpm exec vitest run test/reviews-intent.test.ts test/reviews-skills.test.ts test/reviews-cancel.test.ts && pnpm deps:validate && pnpm typecheck`

### S9. Client hooks

- Package / layer: client / lib
- Files: `client/src/lib/hooks/intent.ts` (new), `client/src/lib/hooks/query-keys.ts`, `client/src/lib/hooks/reviews.ts`, `client/src/lib/hooks/index.ts` (if it re-exports domains)
- Do: `queryKeys.prIntent(prId)`; `usePrIntent(prId)` → `api.get<PrIntentResponse>(\`/pulls/${prId}/intent\`)`, `enabled: !!prId`; `useRecomputeIntent(prId)` → `api.post<PrIntentResponse>(\`/pulls/${prId}/intent/recompute\`, {})`, `onSuccess` sets the query data, `meta: { errorUi: "inline" }`; `invalidatePrRuns` also invalidates `prIntent(prId)`.
- Skills: frontend-architecture, typescript-expert, react-best-practices
- Depends on: S1
- Check: `cd client && pnpm typecheck && pnpm exec vitest run reviews`

### S10. Intent card on the Overview tab

- Package / layer: client / app
- Files: `client/src/app/repos/[repoId]/pulls/[number]/_components/IntentCard/` (new: `IntentCard.tsx`, `constants.ts`, `helpers.ts`, `styles.ts`, `index.ts`, `IntentCard.test.tsx`, `helpers.test.ts`), `_components/OverviewTab/OverviewTab.tsx` (+ new `constants`? only if needed), `page.tsx`, `client/messages/en/intent.json` (new), `client/messages/en/prReview.json`
- Do: card per the client spec Behaviour 1–2 (states: loading, error, empty + Derive now, ready, failed, stale). Helpers: `isSafeSourceUrl(url)` (`https:` and host `github.com` via `new URL`), `confidenceKey`, `changeTypeKey`, `sourceStateKey(source)`, `showTotalCost(record)`. Reuse the existing cost formatter (search `grep -rnE "function (format|relative)" src` — e.g. `RunCostBadge`, relative-time helper) instead of writing one. `OverviewTab` gets `prId` and renders `<IntentCard prId={prId} />` above the description; move the hardcoded "Description" to `prReview` messages. `page.tsx:161` passes `prId`. Links open in a new tab with `rel="noreferrer noopener"`. No `<…>` in message strings.
- Skills: frontend-architecture, typescript-expert, next-best-practices, react-best-practices, react-testing-library, security
- Depends on: S9
- Check: `cd client && pnpm exec vitest run IntentCard && pnpm typecheck && pnpm lint`

### S11. Trace drawer: intent block and row

- Package / layer: client / app
- Files: `RunTraceDrawer/constants.ts` (`PROMPT_COLORS.intent`), `RunTraceDrawer/helpers.ts` (`intentTraceSummary(trace.intent)` returning a message key + values), `RunTraceDrawer/_components/TraceBody/TraceBody.tsx`, `RunTraceDrawer/RunTraceDrawer.test.tsx`, `RunTraceDrawer/helpers.test.ts` (create if absent), `client/messages/en/runs.json`
- Do: `PromptBlock` "Intent" after "Skills" when `prompt_assembly.intent != null`; Configuration row "Intent" when `trace.intent` is present; nothing for old traces.
- Skills: frontend-architecture, typescript-expert, react-best-practices, react-testing-library
- Depends on: S1
- Check: `cd client && pnpm exec vitest run RunTraceDrawer && pnpm typecheck`

### S12. Whole-change verification and e2e check

- Package / layer: all
- Files: none new (fix-ups only)
- Do: run the "Verification" list below; run the `frontend-architecture` greps (none may gain a line) and the `onion-architecture` manual greps; run `./scripts/e2e.sh` if available and confirm flows 02, 04, 07 still pass.
- Skills: typescript-expert
- Depends on: S1–S11
- Check: every command in "Verification (whole change)"

## Contracts and data

- Zod contracts (both copies): `IntentConfidence`, `IntentChangeType`, `IntentStatus`, `IntentSourceKind`, `IntentSource`, `PrIntentRecord` (redefined), `PrIntentResponse`, `IntentClassification` (bound-free), `RunIntentTrace`, `PromptAssembly.intent`, `RunTrace.intent`, `IssueMeta.is_pull_request`; `FEATURE_MODELS.review_intent` default → `openrouter` / `openai/gpt-4.1-mini`; port additions `IssueRef`, `GitHubClient.listClosingIssues`, `GitHubClient.getFileContent`. `Intent` (brief) and `SettingsKnown` unchanged.
- Migration: yes — `pr_intent` gets 14 add-only columns (justified per column in the server spec); generated by `pnpm db:generate`; no data migration (table is empty, every new column has a default or is nullable).

## Tests

- `server/test/intent-domain.test.ts` — happy: refs, ticket keys, doc links parsed; budget and confidence; edge: `..`/encoded traversal, other repo/host, non-text extension, model `unclear` downgrade. Mocks: none.
- `server/test/intent-service.test.ts` — happy: first `forReview` classifies, second reuses (1 LLM call); doc fetched at head SHA → `explicit`; edge: LLM throws → `failed`, `forReview` resolves with no record, review not blocked; concurrent calls share one LLM call; external link never requested (`MockGitHubClient.calls`). Mocks: `MockLLMProvider`, `MockGitHubClient`, in-memory store.
- `server/test/intent.it.test.ts` — round-trip and `total_cost_usd` accumulation. Postgres (testcontainers).
- `server/test/reviews-intent.test.ts` — happy: intent in every agent's prompt and trace, one source call; edge: source throws → run done without intent. Mocks: fake ports, `MockLLMProvider`.
- `server/test/adapters.test.ts` (extend) — `getFileContent` refuses directory / oversize; `is_pull_request`.
- `server/test/routes-smoke.test.ts` (extend) — both routes, 404.
- `reviewer-core/test/prompt.test.ts` (extend) — omitted slot unchanged; order; fence escaping; truncation; weak line.
- `reviewer-core/test/run.test.ts` (extend) — ungrounded finding still dropped with intent. Mocks: `stubLLM`.
- `client/.../IntentCard/helpers.test.ts`, `IntentCard.test.tsx` — states, Derive now posts once, inline error. Mocks: `mockApi`.
- `client/.../RunTraceDrawer/RunTraceDrawer.test.tsx`, `helpers.test.ts` — intent block/row; old trace unchanged.

## Verification (whole change)

- server: `pnpm typecheck` · `pnpm deps:validate` · `pnpm exec vitest run --exclude '**/*.it.test.ts'` · `pnpm exec vitest run .it.test`
- client: `diff -r server/src/vendor/shared client/src/vendor/shared` · `pnpm lint` · `pnpm deps:validate` · `pnpm typecheck` · `pnpm test` · `pnpm build`
- reviewer-core: `npm test` · `npm run typecheck`
- e2e flows that may break: `02-repo-pulls-detail` and `04-pr-findings` (PR detail page gains the Intent card; the empty state must not hide existing text), `07-settings` (Feature Models section; label text of `review_intent` unchanged, description changed).

## Risks and open questions

Risks and mitigations:

- **Prompt injection via PR body, issues, linked docs** (OWASP LLM01): every source fenced with `wrapUntrusted` in the classification call; no tools; output parsed by `IntentClassification` and clamped; in the review prompt the intent is fenced again and framed as "derived, unverified, not evidence"; `INJECTION_GUARD` already forbids descoping a real defect. A poisoned intent can at most bias emphasis; it cannot create a finding (grounding) or change the score rule.
- **SSRF via links**: no URL from untrusted text is ever requested. Docs are fetched only as `(owner, name, path, ref)` through the GitHub contents API on the fixed API host, with owner/name from our DB, path validated (`..`, absolute, encoded, NUL, extension), size refused before decoding; clone reads go through `readContainedFile` (symlink-safe).
- **Stale intent**: hash over the rendered input + model + prompt version decides reuse before every review; `stale` flag on GET for the card; manual recompute. Residual: an edited linked issue is detected only at the next review (when it is re-fetched), which is the point of the hash.
- **Wrong intent biasing the review**: confidence derived from sources, not model self-report (Xiong et al.); `weak` intents get a "give it little weight" line; the intent is visible in the trace and on the card for audit; grounding unchanged.
- **Cost**: one cheap-model call per input hash, capped input (24k chars ≈ 7k tokens) and output (2k tokens); single-flight for concurrent reviews; failure backoff 10 min; recompute rate-limited 6/min. Cost stored per PR (last + total) and shown.
- **Latency added to every review**: GitHub calls (≤ 9) and one LLM call before the first agent; bounded by adapter timeouts and `CLASSIFY_TIMEOUT_MS`; cached path makes only GitHub calls. If this proves slow, a later change can skip re-gathering when `head_sha` and `updated_at` are unchanged (not in this plan).
- **GitHub rate limits**: GraphQL ~1 point of 5 000/h; ≤ 5 issue + ≤ 3 contents REST calls per review; failures degrade to fewer sources.
- **Private repos / token scopes**: all calls use the configured `GITHUB_TOKEN`; a 403/404 records the source as `fetched: false`. Cross-repo refs limited to the same owner. Classification input is sent to the chosen LLM provider — the same exposure as the review itself.
- **Model choice**: a reasoning default could fail strict schemas or run long (INSIGHTS); proposed non-reasoning default.

Open questions:

1. Default `review_intent` model: `openrouter` / `openai/gpt-4.1-mini` (proposed) / keep `gpt-4.1` / `deepseek/deepseek-v4-flash`.
2. Cross-repo issue refs: fetch same-owner only (proposed) / never / any repo the token can read.
3. Add the classification cost to the PR list `total_cost_usd`: no, this milestone (proposed) / yes.
4. Plan/spec files changed in the PR but not linked in the body: ignore (proposed) / include automatically as docs.
5. Intent card placement: Overview tab (proposed) / Findings tab.
6. External doc links (Notion, Google Docs): recorded only, the URL text is not given to the model (proposed) / pass the URL text inside the fence as a hint.

## Out of scope

- Smart Diff (other half of M3).
- Jira/Linear content fetching; any non-GitHub fetch.
- Intent on PR sync or on every PR detail view; background jobs.
- Per-agent or global intent toggle; manual editing of the intent.
- Classification history beyond the latest record.
- Changing `INJECTION_GUARD`, grounding, or score recomputation.
- Architecture review and security review of the finished code, done by separate agents (`architecture-reviewer`, security review) after `plan-verifier`.
- Documentation updates (`server/README.md` API map, `docs/architecture.md` sequence) — done by `doc-writer`.
