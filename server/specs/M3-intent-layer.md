# M3 · Intent Layer (server) — implemented

Client side: `client/specs/M3-intent-layer.md`.

## Goal
Today a review sees only the diff and the raw PR body, so it cannot tell
needed changes from scope creep. The Intent Layer derives the PR's purpose
before the review with a cheap model, stores it, shows it on the PR page and
hands it to every agent next to the diff.

## User-visible behaviour
- **Derive** (`POST /pulls/:id/intent/derive`, body `{force?: boolean}`,
  rate limit 10/min):
  1. Load the PR, its repo, commits and files (workspace-scoped).
  2. `extractReferences` (pure) finds references in title, branch and body:
     - issues: `closes/fixes/resolves #N`, bare `#N`, same-repo issue URLs
       (keyword refs first, own PR number excluded, max 3);
     - specs/plans: repo paths ending `.md/.mdx/.txt/.adoc`, or
       `github.com/<owner>/<repo>/blob/<ref>/<path>` of the same repo (max 3);
     - recorded only (never fetched): cross-repo `o/r#N`, Jira keys `ABC-123`,
       external http(s) URLs → status `not_fetched`.
  3. Read the sources:
     - issues via `github.getIssue` (4k chars each); 401/403/404/any error →
       `unreachable`;
     - specs via `git.readFileAt(repo, headSha, path)` (6k chars each). If that
       fails and the file is changed in the PR, the added (`+`) lines from the
       diff are used instead (`truncated`); otherwise `unreachable`.
     - the PR body counts only with ≥ 30 meaningful chars after stripping HTML
       comments and empty template headings / checkboxes.
     - indirect data is always sent: title, branch, ≤ 20 commit subjects,
       ≤ 50 changed paths, +/- stats, added dependency-manifest lines.
  4. `inputs_hash` = FNV-1a over title, body, branch, head SHA, model and refs.
     Same head + hash + model in `pr_intent` and no `force` → the stored
     intent is returned, no LLM call ("reused").
  5. Otherwise ONE structured call (`schemaName: 'IntentDerivation'`) with the
     `review_intent` feature model (default `openrouter` / `anthropic/claude-haiku-5.5`,
     no sampling params). Every source goes in `wrapUntrusted('<kind>:<ref>')`;
     numbers stay outside the wrappers. Total untrusted input ≤ ~24k chars.
  6. Confidence: `score = min(evidence ceiling, model self_confidence)`.
     Ceiling: spec/plan or issue read → 1.0, description → 0.69, otherwise
     0.39; a spec/issue that was referenced but unreadable caps it at 0.69.
     Level: ≥ 0.7 high, ≥ 0.4 medium, else low.
  7. Upsert into `pr_intent` (cost kept there, not added to the PR's cost).
- **Read** (`GET /pulls/:id/intent`): the stored intent, `stale: true` when
  the PR head moved since it was derived, or `null`.
- **Review** (`POST /pulls/:id/review`): unchanged request. Before the agents
  run, a `Deriving PR intent` step derives (or reuses) the intent. This step
  never fails a run: on any error it logs `Intent unavailable — continuing
  without it` and the review goes on without intent.
- Every agent prompt gets `## PR intent (derived, unverified)` after
  `## PR description` and before the diff: a trusted instruction (use intent
  only to judge scope; flag out-of-scope changes with a line citation; intent
  never lowers severity or removes findings), then the intent wrapped as
  `wrapUntrusted('pr-intent', …)`. The injection guard stays last. Without an
  intent the prompt is byte-identical to before.
- Run trace: `prompt_assembly.intent` holds the rendered intent; `specs_read`
  lists the spec/plan paths that were read.

## API
| Method | Path | |
|---|---|---|
| GET | `/pulls/:id/intent` | `PrIntentRecord \| null` |
| POST | `/pulls/:id/intent/derive` | `DeriveIntentInput` → `PrIntentRecord` |
| POST | `/pulls/:id/review` | unchanged; derives intent before agents run |

## Contract & data changes
- `brief.ts`: `IntentConfidence`, `IntentSourceKind`, `IntentSourceStatus`,
  `IntentSource`, `IntentRiskArea`; `Intent` gains nullish `risk_areas`,
  `confidence`, `confidence_score`, `sources` (old rows / `PrBrief` still parse).
- `review-api.ts`: `PrIntentRecord` gains `head_sha`, `stale`, `provider`,
  `model`, `tokens_in`, `tokens_out`, `cost_usd`, `derived_at`; new
  `DeriveIntentInput`.
- `trace.ts`: `PromptAssembly.intent`.
- `platform.ts`: `review_intent` default → `openrouter` / `anthropic/claude-haiku-5.5` (Claude Haiku 5.5 via OpenRouter, so the Settings picker lists it with live price).
- `adapters.ts`: `GitClient.readFileAt(repo, ref, path)` (`git show
  <ref>:<path>`, rejects absolute, `..`, scheme and option-like input).
- `pricing.ts`: `claude-haiku-5-5` and `anthropic/claude-haiku-5.5` ($0.10 / $0.50 per 1M tokens).
- `pr_intent`: add-only columns `confidence`, `confidence_score`, `head_sha`,
  `inputs_hash`, `provider`, `model`, `tokens_in`, `tokens_out`, `cost_usd`,
  `risk_areas`, `sources`, `derived_at`.
- New module `modules/intent/` (sole owner of `pr_intent`; the unused
  `upsertIntent` / `getIntent` were removed from the reviews repository).
- reviewer-core: `PromptParts.intent`, `ReviewInput.intent`, `renderIntentBlock`.

## Out of scope
- Fetching external (non-GitHub) URLs, cross-repo issues or Jira.
- Invalidating the cache when only an issue body changes (use Re-derive).
- Adding intent cost to the PR's total cost.
- Locking against concurrent derives (last write wins).

## Acceptance
- [x] Old `Intent` payloads still parse → `test/contracts.test.ts`
- [x] Prompt section present, wrapped, between description and diff; absent without intent; `</untrusted>` escaped; guard last → `reviewer-core/test/prompt.test.ts`, `reviewer-core/test/run.test.ts`
- [x] Reference regexes (hex colours, own number, unsafe paths), confidence matrix, template body, wrapping, limits → `test/intent-helpers.test.ts`
- [x] Cache + force, unreachable issue, spec fallback, LLM error → `null` → `test/intent-service.test.ts`
- [x] `readFileAt` reads at a commit and rejects unsafe paths → `test/git-read-file-at.test.ts`
- [x] HTTP: GET null → derive → GET → stale after head moves → `test/intent.it.test.ts`
- [x] Review run: intent in trace, failing intent still `done`, second run reuses → `test/reviews.it.test.ts`
