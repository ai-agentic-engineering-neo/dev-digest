# Spec: PR Brief — PR Why + Risk Brief (server) | Spec ID: SPEC-03 | Status: approved

Supersedes: none
Milestone: M5 · Related specs: [client](../../client/specs/M5-pr-brief.md); reads the outputs of
[M3 intent](M3-intent-layer.md), [M3 smart diff](M3-smart-diff.md), [M4 blast radius](M4-blast-radius.md) and the
attachments of [SPEC-01 project context](M5-project-context-folder.md)
Design: `pr-brief/screen_pr_detail.jsx` + `pr-brief/data.jsx` (session prototype); analysed in the client spec

Written by the `spec-creator` agent (rules: [`.claude/agents/spec-creator.md`](../../.claude/agents/spec-creator.md)).
Status moves draft → approved (by the user, with no open clarification left) → implemented.
A spec describes behaviour and limits, not implementation. One to three pages.

## Problem and why

A reviewer opens someone else's PR cold: no idea why it exists, what is risky, or where to start. DevDigest already
computes the pieces — intent (M3), file roles (M3 smart diff), blast radius (M4), grounded findings — but nothing
turns them into one short brief. This adds one cached, on-demand model call that writes a summary, concrete risks and
a reading order from those already-computed facts, never from diff hunk bodies.

## Goals / Non-goals

- Goal: `GET /pulls/:id/brief` returns the cached brief with no model call; `POST /pulls/:id/brief` generates a new
  one with exactly one structured model call on the `risk_brief` feature model.
- Goal: every file a risk cites is a file of the PR or of its blast-radius map; every focus item cites a PR file and a
  line inside one of that file's changed hunks.
- Goal: the brief is generated with fewer facts when intent, blast radius or specs are missing, and says which.
- Goal: the model input stays within 8,000 tokens, with a fixed cut order.
- Non-goal: Prior PRs / PR history in the brief (M4 P3); the contract's `PrHistory` stays unused.
- Non-goal: automatic spec selection; only documents users already attached to agents are read (AC-18).
- Non-goal: computing intent or blast radius from the brief routes (a second model call / an index job).
- Non-goal: sending diff hunk bodies, file contents or commit messages to the model.
- Non-goal: fetching linked issues from GitHub; the brief reads only what the intent step stored.
- Non-goal: generating the brief automatically on PR open, sync or review run; regenerating on read.
- Non-goal: an MCP tool for the brief; streaming progress; storing failed generations.
- Non-goal: invalidating the brief when intent, reviews or the index change while the head SHA stays the same.

## User stories

- US-1 As a reviewer, I want a brief that says what the PR does and why, so that I start with context.
- US-2 As a reviewer, I want concrete risks tied to real files, so that I know what could break.
- US-3 As a reviewer, I want a reading order of `file:line` with reasons, so that I read the important lines first.
- US-4 As a reviewer, I want the brief kept until the PR changes, so that a reload costs nothing.
- US-5 As the workspace owner, I want one bounded model call per brief, visible in logs, so that cost is predictable.

## Acceptance criteria (EARS)

Read and cache

- AC-1 WHEN `GET /pulls/:id/brief` is called for a PR with no stored brief, the brief route SHALL answer 200 with
  `brief: null` and `stale: false`.
  Verify: it — empty `pr_brief`; assert body.
- AC-2 WHEN `GET /pulls/:id/brief` is called for a PR with a stored brief, the brief route SHALL return it without
  any LLM or GitHub call.
  Verify: it — seed a row; LLM and GitHub mocks record 0 calls.
- AC-3 WHEN the stored brief's head SHA differs from the PR's current head SHA, the brief route SHALL return the
  stored brief with `stale: true` and SHALL NOT regenerate it.
  Verify: unit — fake store with `head_sha: a`, PR head `b`; `stale` true; 0 LLM calls.
- AC-4 IF the PR does not exist in the caller's workspace, THEN both brief routes SHALL answer 404.
  Verify: it — unknown id on GET and POST.

Generate

- AC-5 WHEN `POST /pulls/:id/brief` is called, the brief service SHALL invoke `completeStructured` exactly once and
  store its validated result as the PR's brief, replacing the previous one.
  Verify: unit — LLM fake counts invocations (1); store fake holds the new brief.
- AC-6 The brief service SHALL request that invocation with no reprompt on invalid output (`maxRetries: 0`), so it
  yields at most one model completion. What is counted as "one model call": one `completeStructured` invocation with
  one structured attempt (`attempts: 1`). The provider SDK may re-send the same HTTP request up to 2 times only when
  no completion came back (connection error, timeout, 408/409/429/5xx; `SDK_MAX_RETRIES` in
  `server/src/adapters/llm/openai.ts:16`, `anthropic.ts:18`, `reviewer-core/src/llm/openrouter.ts:57`); such a
  re-send is not a model call by this definition and is not visible in `attempts`.
  Verify: unit — captured request has `maxRetries: 0`; the log line has `calls: 1, attempts: 1`.
- AC-7 The brief service SHALL take the provider and model from the workspace's `risk_brief` feature-model setting,
  else the registry default (`openai` / `gpt-4.1`).
  Verify: unit — settings fake with an override; captured request uses it; without it, the default.
- AC-8 The stored brief SHALL carry its own output (summary, risks, review focus) and input metadata only: the head
  SHA it was generated for, generation time, provider/model, and the missing and trimmed inputs; it SHALL NOT store
  copies of the intent or the blast radius.
  `missing` and `trimmed` are plain string lists in the contract (`z.array(z.string())`, no enum), so an unknown value
  never fails parsing. A `missing` entry is `<input>:<reason>` from this fixed list: `intent:not_computed`,
  `intent:failed`, `blast:no_data`, `blast:flag_off`, `blast:index_failed`, `blast:repo_too_large`,
  `blast:index_partial`, `blast:caller_limit`, `specs:none_attached`, `specs:no_clone` (the last two blast values mean
  partial data). `trimmed` values are listed in AC-22.
  Verify: unit — stored JSON has these keys and no `intent`/`blast`/`history`; the contract parses
  `missing: ['other:new']`.
- AC-9 WHEN a second `POST` for the same PR arrives while a generation is in flight, the brief service SHALL answer
  both with the result of the single in-flight invocation.
  Verify: unit — deferred LLM fake; two calls; 1 invocation, equal results.
- AC-10 IF the PR has no stored changed files, THEN the brief route SHALL answer 422 `no_changed_files` without a
  model call.
  Verify: unit — empty file list; error code; 0 LLM calls.

Model input

- AC-11 The brief prompt SHALL NOT contain any line of a diff hunk body.
  Verify: unit — a file patch with the body line `SENTINEL_HUNK_BODY`; no message contains it.
- AC-12 The brief prompt SHALL list every changed file with its path, additions, deletions, smart-diff role and the
  new-side line ranges of its hunks, taken from the `@@` headers only.
  Verify: unit — patch `@@ -10,4 +12,7 @@`; message contains the path, counts, role and `12-18`.
- AC-13 WHERE a `ready` intent is stored for the PR, the brief prompt SHALL contain its intent, in-scope, out-of-scope,
  change type and risk areas.
  Verify: unit — intent fake `ready`; fields present in the message.
- AC-14 WHERE the blast radius is available, the brief prompt SHALL contain its summary, the changed symbols and the
  callers (name, file, line).
  Verify: unit — blast fake; summary and a caller `file:line` present.
- AC-15 The brief prompt SHALL contain the PR title and the PR description cut to 4,000 characters before any regex
  runs on it.
  Verify: unit — 64 KB body of `\r`; message holds ≤ 4,000 body chars; rendering takes < 50 ms.
- AC-16 WHERE the stored intent lists `issue` sources, the brief prompt SHALL contain each one's reference and title
  (the source label), and the brief service SHALL make no GitHub call.
  Verify: unit — intent sources with `#12 Fix login`; label present; GitHub fake records 0 calls.
- AC-17 WHERE each agent's latest review of the PR has findings (the M3 smart-diff rule), the brief prompt SHALL
  contain each finding's file, line, severity and title, most severe first (`CRITICAL` > `WARNING` > `SUGGESTION`,
  the `Severity` enum of `server/src/vendor/shared/contracts/findings.ts:11`).
  Verify: unit — review fake with a `CRITICAL` and a `SUGGESTION` finding; `src/a.ts:42 CRITICAL` listed before the
  `SUGGESTION` one.
- AC-18 WHERE documents are directly attached to the repository's enabled agents, the brief prompt SHALL contain the
  text, read from the clone, of at most 3 of them: the union over those agents' own attachments, de-duplicated by
  path, ordered by the number of enabled agents that attach each one directly (most first), then by path. Documents
  inherited through an agent's linked skills SHALL NOT be included or counted. A document that cannot be read from
  the clone SHALL be skipped and the next one in that order takes its place; IF attachments exist but none is
  readable, THEN the brief SHALL list `specs:none_attached` in `missing`.
  Verify: unit — 5 direct attachments counted 3/2/1/1/1 (one shared) plus one skill-only document; the skill-only one
  is absent; the 2-count document is unreadable, so the 3-count one and the next two by path are read, in order; a
  second case with every document unreadable gives `specs:none_attached`.
- AC-19 The brief prompt (system and user messages) SHALL be at most 8,000 tokens counted with the shared tokenizer
  (`cl100k_base`) for every input, reached by the caps of AC-41 and the cuts of AC-20 and AC-40.
  Verify: unit — inputs sized to 20,000 tokens; counted prompt ≤ 8,000.
- AC-20 IF the inputs exceed 8,000 tokens, THEN the brief service SHALL cut, in this order and only until the prompt
  fits: attached specs (last first), finding facts, blast callers together with the endpoints and crons attributed
  through them (`blast/domain.ts`, `mapBlastResult`; keeping the summary and changed symbols), files
  beyond the 100 with the most changed lines (keeping the file and line totals), the PR description down to 1,000
  characters. IF the prompt is still over the budget after these cuts, THEN the last cut of AC-40 applies.
  Verify: unit — oversized specs and callers; specs dropped first, then callers; files and description intact.
- AC-21 The brief service SHALL NOT cut the PR title, the intent or the instructions by the budget cuts of AC-20 and
  AC-40; the title and the intent fields are only capped once, on input, by AC-41.
  Verify: unit — every cut step applied; title and intent present exactly as capped by AC-41, system prompt in full.
- AC-22 WHEN an input is cut by the budget, the stored brief SHALL list it once in `trimmed`, using only the values
  `specs`, `findings`, `blast_callers`, `files`, `description`, `hunk_ranges` and `blast_symbols` (AC-20, AC-40).
  Verify: unit — oversized specs and callers; `trimmed` equals `['specs', 'blast_callers']`.
- AC-23 The brief service SHALL put the PR title, description, issue labels, spec text, intent text, finding titles,
  file paths and caller names in the prompt only inside `wrapUntrusted` fences.
  Verify: unit — each value appears only inside a fence in the rendered messages.

Degradation

- AC-24 IF no `ready` intent is stored for the PR, THEN the brief service SHALL generate the brief without it and
  list `intent:not_computed` or `intent:failed` in `missing`.
  Verify: unit — intent fake returns none / `failed`; brief stored; `missing` holds `intent:not_computed` /
  `intent:failed`.
- AC-25 IF the blast radius is degraded, empty or cut at the caller limit, THEN the brief service SHALL generate the
  brief and list one of `blast:no_data`, `blast:flag_off`, `blast:index_failed`, `blast:repo_too_large` (missing) or
  `blast:index_partial`, `blast:caller_limit` (partial) in `missing`.
  Verify: unit — blast fake `degraded: true, reason: 'index_failed'` gives `blast:index_failed`; a blast with
  `caller_limit` set gives `blast:caller_limit`.
- AC-26 IF no document is directly attached to the repository's enabled agents, or the repository has no clone, THEN
  the brief service SHALL list `specs:none_attached` or `specs:no_clone` in `missing`.
  Verify: unit — empty attachments give `specs:none_attached`; repo without clone gives `specs:no_clone`.

Output validation

- AC-27 WHEN a risk cites a file that is neither a changed file of the PR nor a file of its blast-radius map
  (changed-symbol files and caller files), the brief service SHALL remove that reference.
  Verify: unit — refs `src/a.ts:3` (changed) and `src/ghost.ts`; only the first kept.
- AC-28 IF a risk has no file reference left, THEN the brief service SHALL drop the risk.
  Verify: unit — risk citing only `src/ghost.ts` is absent.
- AC-29 The brief service SHALL keep only risk file references of the form `path`, `path:N` or `path:N-M`, matching
  the path part exactly, with the first kept reference as the risk's click target. Grammar: a reference is split at
  its last colon only when the text after it is `N` or `N-M` in decimal digits only, with no sign, N ≥ 1 and M ≥ N;
  the part before that colon is then the path. Otherwise the whole reference is the path. Either way the path SHALL
  equal a known file path (AC-27) exactly — no case folding, no `a/`, `b/` or `./` stripping, no separator
  normalisation — so a malformed reference such as `src/a.ts:x`, `src/a.ts:0`, `src/a.ts:9-3`, `:12` or an empty
  string matches no file and is removed.
  Verify: unit — `package.json`, `src/a.ts:12`, `src/a.ts:12-18` kept (path `src/a.ts`, lines 12 / 12–18);
  `src/a.ts:x`, `src/a.ts:0`, `src/a.ts:9-3`, `src/a.ts:+3`, `:12`, `''`, `./src/a.ts`, `b/src/a.ts`, `SRC/a.ts`
  removed; a known file literally named `weird:x` is kept whole.
- AC-30 IF a review-focus item names a file that is not a changed file of the PR, THEN the brief service SHALL drop
  the item.
  Verify: unit — focus on a blast-only file is dropped.
- AC-31 IF a review-focus line is outside every new-side hunk range of its file, THEN the brief service SHALL drop
  the item.
  Verify: unit — hunk `+10..20`; line 99 dropped, line 15 kept; a file with no patch drops all its items.
- AC-32 The brief service SHALL keep the review-focus items in the order the model returned them.
  Verify: unit — order preserved after a middle item is dropped.
- AC-33 The brief service SHALL clamp the output to at most 5 risks, 7 review-focus items, a summary of 800
  characters, titles of 80 and reasons of 200, and SHALL map a risk kind outside the intent risk kinds to `other`.
  Verify: unit — 9 risks, a 2,000-char summary, kind `db_migration`; clamped values stored.
- AC-34 The brief routes SHALL answer with bodies that parse against the shared brief response contract, whose
  `PrBrief` has `summary` and `review_focus` in both copies of `brief.ts`.
  Verify: it — response validated by the route schema; `scripts/check.sh contracts` prints no diff.

Failure

- AC-35 IF the `risk_brief` provider has no API key, THEN the brief route SHALL answer 409 `not_configured`, naming
  the Risk Brief model in Settings → Models, without a model call.
  Verify: unit — LLM resolver throws `NotConfiguredError`; 409 and the message.
- AC-36 IF the model call fails, times out after 60 s or returns output that fails the schema, THEN the brief route
  SHALL answer 502 `brief_failed` and leave the stored brief unchanged.
  Verify: unit — LLM fake throws; store fake keeps the old brief.

Observability and seed

- AC-37 WHEN a generation ends, the brief service SHALL write one log line with the PR id, provider/model, `calls`,
  `attempts`, estimated input tokens, provider tokens in/out, cost, risks and focus items kept and dropped, and the
  missing and trimmed inputs.
  Verify: unit — logger fake receives one `brief: generated` line with these keys.
- AC-38 The brief log lines SHALL NOT contain PR, issue or spec text.
  Verify: unit — body sentinel absent from every logged object.
- AC-39 WHEN the database is seeded, the seed SHALL store one brief for demo PR #483 with its stored head SHA, risks
  and focus items citing its files and lines inside its seeded hunks, and SHALL leave an existing brief untouched.
  Verify: it — seed twice; one `pr_brief` row for #483; `GET` returns it with `stale: false`.

Budget (last cut)

- AC-40 IF the prompt is still over 8,000 tokens after every cut of AC-20, THEN the brief service SHALL list at most
  the first 20 hunk ranges per file followed by "+N more", and, if still over, keep dropping the file with the fewest
  changed lines, going below 100 listed files, until the prompt fits (file and line totals kept), and, if still over,
  list at most the first 50 changed symbols followed by "+N more" — fewer, down to none, while the prompt is still
  over; the review-focus check of AC-31 SHALL still use all of a file's hunk ranges, and the brief route SHALL NOT
  refuse an input for its size. Because the capped core of AC-41 alone is at most 7,000 tokens, these cuts always end
  with a prompt within the budget.
  Verify: unit — (a) 300 files with 50 hunks each and every AC-20 cut applied: the prompt is ≤ 8,000 tokens, a file
  shows 20 ranges and `+30 more`, `trimmed` holds `hunk_ranges` and `files`, the POST succeeds, and a focus item on
  that file's 40th hunk is kept; (b) 600 changed symbols with every earlier cut applied: the prompt is ≤ 8,000 tokens,
  50 symbols and `+550 more` are present, `trimmed` holds `blast_symbols`.
- AC-41 Before the budget is applied, the brief service SHALL cap these inputs once, keeping the start of each value:
  PR title ≤ 300 characters; intent text ≤ 600 characters; in-scope and out-of-scope ≤ 8 items each, each item ≤ 200
  characters; intent risk areas ≤ 5, each label ≤ 80 characters with ≤ 3 paths of ≤ 300 characters; ≤ 5 linked-issue
  labels, each (reference and title) ≤ 200 characters; the blast summary ≤ 300 characters; each changed symbol's
  name ≤ 120 characters, file ≤ 300 characters and kind ≤ 20 characters. The intent numbers are those of the M3
  intent (`MAX_TITLE_CHARS`, `MAX_INTENT_TEXT`, `MAX_SCOPE_ITEMS`, `MAX_SCOPE_ITEM_CHARS`, `MAX_RISK_AREAS`,
  `MAX_RISK_LABEL_CHARS`, `MAX_RISK_PATHS`, `MAX_RISK_PATH_RAW_CHARS`, `MAX_ISSUES` in
  `src/modules/intent/constants.ts`), which already clamps every stored intent on write (`clampClassification`); the
  brief applies them again on read so the bound does not depend on another module's writer. The symbol name cap
  reuses repo-intel's `MAX_SIGNATURE_CHARS` (120) and the file cap the intent path cap (300). Each value of the
  capped core — title, intent text, each scope item, each risk-area label and path, each issue label, the blast
  summary, and the PR description at its 1,000-character floor — SHALL also be held to a token cap counted with
  `cl100k_base`, keeping the start of the value: its character cap ÷ 2, rounded up (title 150, intent 300, scope
  item 100, risk label 40, issue label 100, blast summary 150, description 500), except a risk-area path at ÷ 3
  (100); ordinary English, code and paths (≥ 3 characters per token) stay within these and are not cut further, while
  dense text (e.g. CJK) is. The totals line and enum values (change type, risk kinds) SHALL be at most 100 tokens,
  and the fixed instructions (system prompt, section headings, fence markers and item separators at the maximum item
  counts) at most 2,000 tokens. The capped core is therefore at most 7,000 tokens, so it alone always fits the
  budget. These caps are fixed input limits, not budget cuts, and SHALL NOT be listed in `trimmed`.
  Verify: unit — (a) a 20,000-char title, a 5,000-char intent, 30 in-scope items of 1,000 chars, 12 risk areas, 9 issue
  labels of 1,000 chars, a 2,000-char blast summary and a 500-char symbol name, plus every AC-20 / AC-40 cut: prompt
  ≤ 8,000 tokens; the title's first 300 chars, the intent's first 600 chars, 8 in-scope items of 200 chars, 5 risk
  areas, 5 issue labels of 200 chars, the summary's first 300 chars and a 120-char symbol name are present; `trimmed`
  does not list them; the rendered instructions alone count ≤ 2,000 tokens; (b) dense text: CJK title, intent, 16
  scope items and 5 issue titles at their character caps, risk labels and paths of emoji, plus every cut: prompt
  ≤ 8,000 tokens, each value ≤ its token cap and starting with its original first characters, `trimmed` unchanged by
  the caps.

## Edge cases

- No brief → AC-1. PR changed since generation → AC-3. Same SHA → AC-2.
- Intent never computed (no review run yet) or failed → AC-24; blast degraded/partial → AC-25; no specs/no clone → AC-26.
- PR with no stored files (not opened yet, server INSIGHTS 2026-11-28) → AC-10.
- Huge PR, huge description or spec → AC-15, AC-19–AC-21; still too big after every cut → AC-40 (never a 422).
- Model invents paths or lines → AC-27–AC-31; returns too much → AC-33; returns nothing valid → AC-36.
- Every risk or focus item dropped → brief stored with empty lists; the client shows a message (client AC-10, AC-11).
- Binary/renamed files with no patch: listed with counts, no ranges; their focus items are dropped (AC-31).
- Double click / two tabs → AC-9. No key → AC-35. LLM down or slow → AC-36.

## Non-functional

- Cost: 1 `completeStructured` invocation and 1 structured attempt per `POST` (AC-5, AC-6), 0 per `GET` (AC-2);
  input ≤ 8,000 tokens (AC-19), reached by the input caps of AC-41, the cut order of AC-20 and then the last cuts of
  AC-40, so it always fits, for any language: after every cut only the capped core is left, bounded in tokens by
  AC-41 — title 150 + intent 300 + scope 16 × 100 + risk labels 5 × 40 + risk paths 15 × 100 + issue labels 5 × 100
  + blast summary 150 + description 500 = 4,900, plus totals and enums 100, plus instructions 2,000 = at most 7,000
  tokens; no input is refused for its size; output capped at 2,000 tokens, or 16,000 for a reasoning model (server INSIGHTS
  2026-11-28).
- Performance: `GET` answers in < 200 ms (one row read); `POST` is bounded by the 60 s model timeout (AC-36).
- Security: untrusted text fenced (AC-23); no keyword denylist; the LLM output schema has no `.min/.max` bounds and
  limits are clamped server-side (AC-33, server INSIGHTS 2026-11-28); author text capped before any regex (AC-15,
  server INSIGHTS 2026-11-29); no GitHub fetch of issue text (AC-16).
- Reliability: a missing intent, blast radius or spec never fails a generation (AC-24–AC-26); a failed generation
  never destroys the previous brief (AC-36).

## Inputs (provenance)

| Input | Provenance |
|---|---|
| Changed files, additions, deletions | `[deterministic: pulls store, PrFile]` |
| Hunk new-side line ranges | `[deterministic: @@ headers of the stored PrFile.patch]` — bodies never sent |
| File roles | `[reused: M3 smart diff, rule-based, no LLM]` |
| Intent, scope, change type, risk areas | `[reused: M3 intent, stored pr_intent record]` |
| Linked issue reference and title | `[reused: M3 intent sources (label)]` — no GitHub call |
| Blast summary, changed symbols, callers | `[deterministic: repo-intel via M4 blast]` |
| Finding file, line, severity, title | `[reused: each agent's latest review, grounded findings]` |
| PR title, description | `[deterministic: pulls store]` |
| Attached specs (≤ 3) | `[reused: SPEC-01 agent attachments, read from the clone]` |
| Summary, risks, review focus | `[new: 1 LLM call]` on `risk_brief` |

## Untrusted inputs

PR title, description, issue labels, attached spec text, file paths, intent text (model output over PR text), finding
titles and blast caller names. Each reaches the prompt only inside `wrapUntrusted` (AC-23); the system prompt says
fenced text is data. No keyword denylist. Model output is checked against the PR's file set and hunk ranges before it
is stored (AC-27–AC-31). The review grounding gate is untouched: the brief creates no findings and changes no score.

## Module interactions

- Module: new `src/modules/brief/`; reads pulls, smart-diff roles, intent, blast, reviews (findings), project-context
  (agent attachments + clone read) and settings through ports wired in the container — no cross-module internals.
- Routes: `GET /pulls/:id/brief` → `{ brief: PrBrief | null, stale: boolean }`; `POST /pulls/:id/brief` → the same
  shape after generation. `PrBrief` becomes `{ summary, risks: Risk[], review_focus: { file, line, reason }[],
  head_sha, generated_at, provider, model, missing: string[], trimmed: string[] }` (values in AC-8, AC-22) in **both**
  `server/src/vendor/shared/contracts/brief.ts` and `client/src/vendor/shared/contracts/brief.ts`; nothing reads
  today's `PrBrief`. `Risk`, `Intent`, `BlastRadius` stay as they are.
- Tables: `pr_brief` (`pr_id` PK, `json`) at `src/db/schema/reviews.ts:98`; head SHA lives in the JSON, no migration.
- `reviewer-core`: only `wrapUntrusted`; no review prompt slot changes.

### Code facts the plan must handle (found while writing this spec)

- Intent is not computed on Overview: `GET /pulls/:id/intent` makes no model call; intent comes only from a review run
  or the recompute route (`src/modules/intent/service.ts`, `get`/`forReview`/`recompute`). A fresh PR has no intent,
  so `intent:not_computed` (AC-24) is a common case, not a corner.
- Linked-issue text is not stored: `IntentSource` keeps `label`, `url`, `chars`, not the body
  (`src/vendor/shared/contracts/review-api.ts:94`). Hence AC-16 uses the label only.
- Blast and intent are not reachable from another module today: `BlastService` is built inside
  `src/modules/blast/routes.ts`, and `blast/index.ts` exports only `mapBlastResult`; `intent/index.ts` exports only a
  type (the service is in the container). The brief needs ports wired in `platform/container.ts`.
- `ChangedSymbol` has no line, so only hunk headers and findings give lines (AC-12, AC-17).
- Seeded PR #482 has no `patch` (e2e INSIGHTS 2026-11-29), so the seeded brief goes on #483, which has hunks.
- `risk_brief` default is `openai`/`gpt-4.1` (`src/vendor/shared/contracts/platform.ts:59`) — a workspace with only
  an OpenRouter key gets AC-35 until a model is set in Settings.

```mermaid
sequenceDiagram
  participant C as client
  participant B as brief route/service
  participant F as pulls / smart-diff / intent / blast / reviews / project-context
  participant L as LLM (risk_brief)
  participant D as pr_brief
  C->>B: POST /pulls/:id/brief
  B->>F: read stored facts (no LLM, no GitHub)
  B->>B: fit to 8,000 tokens, fence untrusted text
  B->>L: completeStructured (1 invocation, maxRetries 0)
  L-->>B: summary, risks[], review_focus[]
  B->>B: drop unknown files and out-of-hunk lines, clamp
  B->>D: upsert json (with head SHA)
  B-->>C: { brief, stale: false }
```

## Design review

Server-relevant decisions (full list in the client spec): risk references are `path`, `path:N` or `path:N-M` with no
`anchor` field, and a `package.json` risk may have no line (AC-29, answer 8); design risk kinds map to the intent kinds
(AC-33); the mock's finding-like focus reasons are approximated by sending grounded findings as facts (AC-17, answer 2).

## Traceability

| AC | User story | Source | Verify |
|---|---|---|---|
| AC-1 | US-4 | flow step 1 | it |
| AC-2 | US-4, US-5 | flow step 5; P1 reload; answer 4 | it |
| AC-3 | US-4 | P2 cache tied to SHA; answer 4 | unit |
| AC-4 | US-1 | edge: unknown PR | it |
| AC-5 | US-5 | key constraint; P2 one call | unit |
| AC-6 | US-5 | answer 3; adapter retries (`openrouter.ts:63`, `openai.ts:16`) | unit |
| AC-7 | US-5 | P2 model from `risk_brief`; answer 18 | unit |
| AC-8 | US-4 | approach: SHA in JSON; answer 10 | unit |
| AC-9 | US-5 | edge: double click | unit |
| AC-10 | US-1 | answer 12; server INSIGHTS 2026-11-28 | unit |
| AC-11 | US-5 | key constraint: no hunk bodies | unit |
| AC-12 | US-3 | answer 1 | unit |
| AC-13 | US-1 | brief inputs: intent | unit |
| AC-14 | US-2 | brief inputs: blast | unit |
| AC-15 | US-1 | server INSIGHTS 2026-11-29 | unit |
| AC-16 | US-1 | answer 5 | unit |
| AC-17 | US-3 | answer 2 | unit |
| AC-18 | US-1 | answer 6 | unit |
| AC-19 | US-5 | P2 budget; answer 7 | unit |
| AC-20 | US-5 | answer 7 | unit |
| AC-21 | US-1 | answer 7 | unit |
| AC-22 | US-5 | explicit degradation | unit |
| AC-23 | US-2 | repo rule `wrapUntrusted` | unit |
| AC-24 | US-1 | degradation: intent | unit |
| AC-25 | US-2 | degradation: blast | unit |
| AC-26 | US-1 | degradation: specs | unit |
| AC-27 | US-2 | rule: files only from PR or blast; answer 9 | unit |
| AC-28 | US-2 | P1 every risk has a file | unit |
| AC-29 | US-2 | answer 8; design G6 | unit |
| AC-30 | US-3 | answer 9 | unit |
| AC-31 | US-3 | answer 1 | unit |
| AC-32 | US-3 | flow: reading order | unit |
| AC-33 | US-2 | server INSIGHTS 2026-11-28; design G7 | unit |
| AC-34 | US-1 | P2 contract in both copies | it |
| AC-35 | US-5 | answer 18 | unit |
| AC-36 | US-4 | edge: LLM failure; answer 3 | unit |
| AC-37 | US-5 | P2 visible in logs | unit |
| AC-38 | US-5 | security | unit |
| AC-39 | US-4 | answer 19; e2e INSIGHTS 2026-11-29 | it |
| AC-40 | US-5 | planner review amendment 3 (user decision): input always fits, no 422 for size; symbol cap (user decision after cross-model review) | unit |
| AC-41 | US-5 | cross-model review SI-1: uncapped core vs AC-19/AC-21/AC-40; M3 intent caps; summary cap (user decision) | unit |

## [NEEDS CLARIFICATION]

- none — all 20 questions answered on 2026-12-06 (recommended option each). Decisions: Q1 hunk ranges + drop
  out-of-range (AC-12, AC-31); Q2 findings as facts (AC-17); Q3 `maxRetries: 0` (AC-6, AC-36); Q4 stale flag (AC-3);
  Q5 issue label only (AC-16); Q6 ≤ 3 agent-attached docs (AC-18, AC-26); Q7 8,000 tokens + cut order (AC-19–AC-22);
  Q8 `path[:N[-M]]` refs (AC-29); Q9 focus on PR files, risks on PR or blast files (AC-27, AC-30); Q10 no snapshots
  (AC-8); Q12 422 (AC-10); Q18 keep default, 409 (AC-35); Q19 seeded brief on #483 (AC-39). Q11, Q13–Q17, Q20 are
  client decisions.

## Changelog

- 2026-12-06 — created (draft, first pass with open questions).
- 2026-12-06 — applied the user's 20 answers; markers removed; ACs renumbered (39); code facts for the planner added;
  awaiting approval.
- 2026-12-06 — approved by the user ("ок, запускай implementation-planner").
- 2026-12-06 — amendments from the implementation-planner's review, decided by the user: AC-17 severities are
  `CRITICAL > WARNING > SUGGESTION` (Verify fixed, behaviour unchanged); `missing`/`trimmed` pinned as string lists
  with fixed values (AC-8, AC-22, AC-24–AC-26); new AC-40 last budget cut (hunk ranges capped at 20 per file, then more
  files dropped; AC-20 points to it); AC-18 counts only direct agent attachments and skips unreadable documents. No AC
  renumbered.
- 2026-12-06 — amendments from the cross-model review (GPT-5.6 Sol): SI-1, SI-2. SI-1: new AC-41 caps the title,
  intent fields and issue labels once on input with the M3 intent numbers (not reported in `trimmed`); AC-21 now
  says "never cut by the budget cuts". SI-2: AC-29 pins the `file_refs` grammar (split at the last colon only for a
  valid `N` / `N-M` suffix; exact path match). No AC renumbered.
- 2026-12-06 — blast symbol cap in AC-40 and summary cap in AC-41, decided by the user after the cross-model review:
  AC-40 lists at most 50 changed symbols (fewer while still over), `trimmed` value `blast_symbols` (AC-22); AC-41
  caps the blast summary at 300 chars and, to bound every remaining list, issue labels at 5, risk-area paths at 300
  chars, symbol name/file/kind at 120/300/20 chars and the instructions at 2,000 tokens; AC-20 states that endpoints
  and crons go with the callers they are attributed through. The cost line now says exactly when the budget can still
  be exceeded (token-dense core text). No AC renumbered.
- 2026-12-06 — token caps on the capped core (closes the dense-text gap), following the user's 'always fits'
  decision: AC-41 adds `cl100k_base` token caps (character cap ÷ 2, risk-area paths ÷ 3), a 100-token cap on totals
  and enums, and a dense-text Verify case; worst-case core 7,000 tokens; AC-19 and AC-40 now state the prompt always
  fits; the cost line restored with the sum. No AC renumbered.
