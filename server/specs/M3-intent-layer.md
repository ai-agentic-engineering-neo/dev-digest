# M3 — Intent layer

Status: draft

## Goal

Before a review, derive the PR's **intent** (motivation + scope + risk areas) from
the title, description, linked tickets and linked plans/specs — or, when there is
no description, from the code changes — with a separate **cheap** model chosen in
Settings. Pass the intent into every agent's review prompt as untrusted data and
show it on the PR page, with an honest confidence level and the sources used.

## Scope

- New onion module `src/modules/intent/` (owner of `pr_intent`): source gathering,
  ticket/doc reference parsing, cache by head SHA, GET/POST routes.
- `reviewer-core`: `deriveIntent` (intent prompt + structured call + caps +
  confidence ceiling) and a `## PR intent` slot in `assemblePrompt`.
- `reviews/run-executor`: derive (or reuse) intent once per round after the diff
  loads; never fail the review because of intent; trace + cost attribution.
- `GitHubClient` port: `getFileAtRef` (Contents API, raw) and
  `listClosingIssueNumbers` (GraphQL `closingIssuesReferences`).
- Settings: `review_intent` default → `openai/gpt-4.1-mini`.
- Client side: [client/specs/M3-intent-layer.md](../../client/specs/M3-intent-layer.md).

## Contracts

### DB — `pr_intent` (migration `0011_*`, add columns only)

One current row per PR (PK `pr_id`). New columns: `head_sha`, `provider`, `model`,
`prompt_version`, `risk_areas` jsonb, `confidence` (`high|medium|low`), `inferred`,
`sources` jsonb, `warnings` jsonb, `tokens_in`, `tokens_out`, `cost_usd` (NULL =
unknown), `duration_ms`, `computed_at`. Cache hit = same `head_sha` + `provider` +
`model` + `prompt_version`.

### `@devdigest/shared` (both vendored copies)

- `brief.ts`: `IntentConfidence`, `IntentSourceKind`, `IntentSourceStatus`,
  `IntentSource {kind, ref, status, note}`, `IntentRiskKind`, `IntentRiskArea {kind, label}`,
  `IntentDraft` = `Intent` + `risk_areas`, `confidence`, `inferred` (model output).
- `review-api.ts`: `PrIntentRecord` = `IntentDraft` + `pr_id, head_sha, provider, model,
  prompt_version, sources, warnings, tokens_in, tokens_out, cost_usd, duration_ms,
  computed_at, stale`; `PrIntentResponse { intent: PrIntentRecord | null }`.
- `trace.ts`: `RunIntentCall`; `RunTrace.intent_call` and `PromptAssembly.intent` (nullish).
- `adapters.ts`: `RepoFileContent`; `GitHubClient.getFileAtRef`, `listClosingIssueNumbers`.

### API

| Route | Purpose |
|---|---|
| `GET /pulls/:id/intent` | Stored intent + `stale` flag, or `{ intent: null }`. Never calls a model. |
| `POST /pulls/:id/intent` | Recompute now (force). 502 when the model call fails; the stored row is kept. |

### Sources and rules

- Tickets (max 3, same repo only): GraphQL closing issues and closing keywords
  (`closes #12`, `fixes owner/repo#12`) → `closing_issue`; bare `#N` / issue URLs →
  `linked_issue`; issue number in the branch → `branch_issue`. References inside
  code blocks, inline code, quotes and HTML comments are ignored.
- Jira / Linear keys and URLs are detected only (`external_ticket`, `referenced`,
  "content unknown"); their content is never fetched or invented.
- Docs (max 3): same-repo `github.com/<o>/<r>/blob/<ref>/<path>`,
  `raw.githubusercontent.com/<o>/<r>/<ref>/<path>` and relative markdown links with a
  text extension (`.md .mdx .markdown .txt .rst .adoc`), fetched through the Contents
  API at the PR head SHA (then the URL's own ref). Other hosts/repos, `..`, other
  extensions → `skipped` with a reason. Not found → `unreachable`.
- Fallback inputs: commit subjects, branch name, changed files, changed symbols
  (repo-intel, best effort) and a capped diff excerpt.
- Confidence ceiling from sources: `high` = a used closing issue or doc; `medium` =
  a used linked/branch issue or a substantive description (≥ 80 chars); else `low`.
  The model may only lower it. No description, ticket or doc → `inferred = true`,
  `confidence = low`, intent starts with "Inferred from code changes:".
- Security: every source is wrapped with `wrapUntrusted()` under `INJECTION_GUARD`,
  Unicode-normalized, stripped of HTML comments and length-capped; the intent model
  has no tools; its output is Zod-validated and capped; in the review prompt the
  intent is again an untrusted block, never an instruction.

### Run integration and observability

Intent runs once per review round after the diff loads. Failure → the review runs
without intent and the log says so. Each run's trace carries `intent_call`, a
`derive_intent` tool call and `prompt_assembly.intent`. When the intent was computed
in that round, its tokens and cost are added to the round's first run (so the PR
cost includes it once).

## Acceptance criteria

- [ ] `review_intent` defaults to `openai/gpt-4.1-mini`; a Settings override is used by the intent call.
- [ ] Second review round on the same head SHA and model reuses the stored intent (no intent model call, `intent_call.status = cached`).
- [ ] New head SHA, model or prompt version → recomputed; GET reports `stale: true` until then.
- [ ] Intent model failure → run status `done`, `intent_call.status = failed`, no `## PR intent` section.
- [ ] Description linking a same-repo plan → doc fetched at head SHA, source `doc` `used`, confidence may be `high`.
- [ ] Link to another host or repo, or a path with `..` → not fetched, source `skipped`.
- [ ] Empty description, no ticket, no doc → `inferred = true`, `confidence = low`.
- [ ] Jira key in the title → `external_ticket` `referenced`; no fetch.
- [ ] PR text, tickets and docs appear in the intent prompt only inside `<untrusted>` blocks; the review prompt has the intent inside `<untrusted source="pr-intent">`.
- [ ] GET/POST on another workspace's PR → 404.
- [ ] The round's first run includes the intent tokens and cost; the other runs do not.

## Out of scope

Blast Radius and the full PR Brief (M4/M5), Jira/Linear content fetch, cross-repo
tickets, timeline cross-references, PR-added plan files that are not linked, intent
history per SHA, a per-agent intent toggle, intent in the CI runner (M6).
