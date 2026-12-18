# Insights

Lessons learned in this package: traps, non-obvious behaviour, approaches that
failed and why. Read before changing non-trivial code here. Maintained by the
`engineering-insights` skill (`.claude/skills/engineering-insights/SKILL.md`).
Append-only: newest at the bottom of each section. Corrections go in as
`> **Superseded YYYY-MM-DD:** …`, never as deletions.

Entry format (Session Notes and Open Questions are `- YYYY-MM-DD — …` one-liners):

```
### YYYY-MM-DD — short imperative title
**Insight:** symptom + root cause — what is non-obvious
**Rule:** ALWAYS/NEVER <action> — because <reason>
**Evidence:** path/to/file.ts → symbolName() | test name | command
```

Only add an entry if it is non-obvious from reading the code, specific, and
actionable cold.

---

## What Works

### 2026-11-27 — Read the `Skills:` run-log line before trusting a with-skills run
**Insight:** `loadPromptSkills()` drops skills that are not linked or are disabled and gives no warning, so a run planned with 4 skills actually ran with 3 (`response-schema` was never ticked), and the order follows `agent_skills.order`, not creation order.
**Rule:** ALWAYS check the trace's Live log line `Skills: name@vN, …` (from `skillsLogLine()`) against the intended list and order before comparing runs — because the UI shows no error for a missing skill.
**Evidence:** `server/src/modules/reviews/repository/skill.repo.ts` → `loadPromptSkills()` | `reviews/helpers.ts` → `skillsLogLine()` | `GET /runs/:id/trace`

## What Doesn't Work

### 2026-11-25 — Persisting a review and its findings as two inserts
**Insight:** `run-executor` wrote `reviews` then `findings` separately, so a failed findings insert left a review with zero findings that the UI shows as a clean run.
**Rule:** ALWAYS persist a review through `ReviewRepository.insertReviewWithFindings` (one `db.transaction`) — because the two rows are one aggregate and must commit together.
**Evidence:** `src/modules/reviews/repository/review.repo.ts` → `insertReviewWithFindings` | test `review-persist-atomic.it.test.ts` (rollback case)

### 2026-11-26 — Colocating DB-backed tests under src/
**Insight:** `server/tsconfig.json` compiles `src/**/*.ts` with no `rootDir`; a `src/**/*.test.ts` importing `test/helpers/pg.ts` shifts the inferred root so output lands in `dist/src/…` and `node dist/server.js` breaks.
**Rule:** NEVER put tests that import from `server/test/` under `src/` — because it silently moves the build output; put them in `server/test/`.
**Evidence:** `server/test/skills.it.test.ts`, `server/test/run-executor-skills.test.ts`

### 2026-11-26 — Storing scan meta only on the rows a scan kept
**Insight:** Conventions keep scan meta in each row's `details.scan`; a scan that keeps nothing writes no row, so answering with `latestScan(rows)` returned null (first scan → empty state again) or an older scan's time/SHA. The tech-lead review caught it; both tests had mocked a page that already had scan meta.
**Rule:** ALWAYS return the scan's own meta object in the scan reply (`scan: scanMeta`) and test a FIRST scan with zero candidates — because derived meta lags whenever nothing is stored.
**Evidence:** `server/src/modules/conventions/service.ts` → `scan()` | test `conventions.it.test.ts` "a FIRST scan that keeps nothing still answers with this scan's meta"

### 2026-11-26 — Read-then-UPDATE of conventions.details loses a concurrent skill_ids mark
**Insight:** `ConventionsService.update()` read the row, built a new `details` object and wrote it back; a `markInSkill` committed in between was overwritten, because the UPDATE only waits for the lock and then writes the stale object.
**Rule:** ALWAYS change `details` via `ConventionsRepository.update(ws, id, makePatch)` (SELECT … FOR UPDATE, patch computed from the locked row) or a single jsonb statement like `markInSkill()` — because any whole-object write from an earlier read races with the badge mark.
**Evidence:** `server/src/modules/conventions/repository.ts` → `update()`, `markInSkill()` | test `conventions.it.test.ts` "a PATCH racing a markInSkill keeps the new skill id"

### 2026-11-27 — [REVIEW NEEDED] Skill rules copied into the agent system prompt hide the skills' effect
**Insight:** an API Contract Reviewer whose system prompt already listed the rules ("changed HTTP method → CRITICAL", "nullable output → WARNING") found every planted break with `Skills: none`, so comparing runs with and without skills showed nothing; a role-only prompt went from 0 CRITICAL / score 70 (no skills) to 4 CRITICAL / score 0 (4 skills) on the same PR.
**Rule:** ALWAYS keep an agent's system prompt role-only and put review rules in skills when you measure skill impact — because the prompt is sent on every run, so rules in it make the without-skills baseline already contain the skills.
**Evidence:** `reviewer-core/src/prompt.ts` → `assemblePrompt()` (system + `## Skills / rules`) | experiment CookBook_fool#22, agent "API Contract Reviewer (lite)"

### 2026-12-02 — Make test wait helpers throw on timeout
**Insight:** a polling helper that just returns when its deadline passes turns "too slow" into a misleading assertion failure later (`reviews[0]` undefined), which looks like a race in production code.
**Rule:** ALWAYS make integration wait helpers throw with the last observed state on timeout, with a budget above cold-container run time (runs take 8–9s) — because a silent return hides the real cause and sends debugging toward the wrong layer.
**Evidence:** `server/test/helpers/runs.ts` → `waitForPrRuns()` | test `reviews.it.test.ts` → "finding actions: accept, dismiss"

### 2026-12-05 — A partial repo-intel index has no decl_file, rank or facts: empty callers prove nothing
**Insight:** `runFullIndex` skips the whole graph → resolveReferences → rank → facts block when the soft budget trips (and resolves nothing if the graph build fails) after `deleteAllForRepo`; `getBlastRadius` used to return `degraded:false` with 0 callers for such an index, which UI/MCP would read as "no callers".
**Rule:** ALWAYS tag a `partial` index `degraded:true, reason:'index_partial'` and show "no callers" only for `degraded:false` — because absence of callers is meaningful only for a complete index.
**Evidence:** `repo-intel/pipeline/full.ts` → `softBudgetReached` block | `repo-intel/service.ts` → `buildPersistentBlast()` | test `repo-intel-blast.it.test.ts` "partial index"

## Codebase Patterns

### 2026-11-21 — [REVIEW NEEDED] Run cost is computed per LLM call but never persisted
**Insight:** reviewer-core returns `costUsd` per run, but `run-executor.ts` keeps only tokensIn/tokensOut and `agent_runs` has no cost column; the static fallback price table has no current Claude model IDs, so `estimateCost()` returns null for them.
**Rule:** ALWAYS derive run cost from `agent_runs.model` + tokens via `container.priceBook.estimate()` and refresh `adapters/llm/pricing.ts` when agents switch models — because unknown models silently price as null/$0.
**Evidence:** `server/src/modules/reviews/run-executor.ts` → `completeAgentRun()` call; `server/src/adapters/llm/pricing.ts` → `PRICING`; spec `docs/specs/m1-run-cost/SPEC.md`
> **Superseded 2026-11-21:** M1 stores the engine's `costUsd` in `agent_runs.cost_usd` instead of re-pricing on read — see "Read run cost from agent_runs.cost_usd, never re-price".

### 2026-11-21 — Read run cost from agent_runs.cost_usd, never re-price
**Insight:** `reviewPullRequest()` already returns `costUsd` (OpenRouter: real `usage.cost`), and M1 persists it once in `agent_runs.cost_usd`; `run_traces.stats.cost_usd` is a copy that pre-M1 traces lack. `null` means unknown (pre-M1, unpriced model, failed/cancelled) and the UI shows "—", not $0.
**Rule:** ALWAYS take run cost from `agent_runs.cost_usd` (trace route merges it via `withRunCost()`, PR list via one `sum()` group-by) and pass explicit `costUsd: null` in every non-done `completeAgentRun()` — because re-pricing from tokens drifts with prices and treating null as 0 hides unpriced runs.
**Evidence:** `server/src/modules/reviews/repository/run.repo.ts` → `getRunTrace()`, `withRunCost()`; `server/src/modules/pulls/routes.ts` → `costByPr`; test `test/run-cost.it.test.ts`

### 2026-11-25 — Server contract changes are not mirrored into the client copy
**Insight:** The server copy of `vendor/shared` is the newer one (has `openrouter`, `AgentVersionConfig`, `AgentManifest`, `CommitFile`); the client copy was not updated, and nothing in CI compares the two.
**Rule:** ALWAYS mirror a `server/src/vendor/shared` change into `client/src/vendor/shared` in the same PR — because no check catches the drift (see client/INSIGHTS.md "Client contract copy lacks openrouter").
**Evidence:** `diff -rq server/src/vendor/shared client/src/vendor/shared` (5 files differ on 2026-11-25)

### 2026-11-26 — Check skill ownership before writing agent_skills
**Insight:** `AgentsService.setSkills()` / `linkSkill()` verify only that the agent is in the workspace. Skill ids are inserted unchecked, so another workspace's skill can be linked. `AgentsRepository.setSkills()` also deletes and then inserts without a transaction.
**Rule:** ALWAYS check that every skill id belongs to the agent's workspace (400 otherwise) and wrap the delete+insert in one transaction — because the FK passes for any existing skill and a failed insert leaves the agent with no skills.
**Evidence:** `server/src/modules/agents/service.ts` → `setSkills()`, `linkSkill()`; `repository.ts` → `setSkills()`; spec `docs/specs/m2-skills/SPEC.md` §3 "Workspace isolation"

### 2026-11-26 — Bump the agent version when its skill links change
**Insight:** `agent_versions.config_json.skills` holds the ordered skill ids at snapshot time, but `setSkills()` never bumps `agents.version`, so after a relink the latest snapshot lies about which skills the agent uses.
**Rule:** ALWAYS bump the agent version and call `snapshotVersion()` after changing `agent_skills` — because eval replays and the version history read skills from the snapshot, not the live link table.
**Evidence:** `server/src/modules/agents/repository.ts` → `snapshotVersion()`, `setSkills()`; contract `AgentVersionConfig.skills`

### 2026-11-26 — Skill plumbing exists end to end except the run executor
**Insight:** `skills`, `skill_versions`, `agent_skills` tables, `Skill`/`AgentSkillLink` contracts, `/agents/:id/skills` routes and reviewer-core's `skills` prompt slot already exist, but `RunExecutor` never passes `skills` to `reviewPullRequest()`, so linked skills have no effect on reviews.
**Rule:** ALWAYS wire new skill work into `run-executor.ts` (load enabled links ordered by `agent_skills.order`) instead of adding a second prompt path — because the engine already renders `## Skills / rules` and omits it when empty.
**Evidence:** `server/src/modules/reviews/run-executor.ts` → `reviewPullRequest({...})` call; `reviewer-core/src/prompt.ts` → `assemblePrompt()`
> **Superseded 2026-11-26:** M2 wired it: the executor loads enabled skills via `PromptSkillsSource.loadPromptSkills()` (`reviews/ports.ts`) and logs `Skills: name@vN`.

### 2026-11-26 — Runs do not record which skills were in the prompt
**Insight:** `agent_runs` and `findings` carry `agent_id` but no skill reference, and the only trace of loaded skills is free text in `run_traces.trace.prompt_assembly.skills`. Per-skill metrics (pull frequency, skill accept rate, findings by category) therefore cannot be derived from existing data; joining through the current `agent_skills` gives wrong numbers for runs made before a relink.
**Rule:** NEVER compute skill-level stats via today's `agent_skills` links — because they do not reflect past runs; show agent-level numbers labelled as the agent's, or add a run→skill table first (M2 decided: no new table).
**Evidence:** `server/src/db/schema/runs.ts` → `agentRuns`; `docs/specs/m2-skills/SPEC.md` §3.4

### 2026-11-26 — Use a bare AppError for 400; ValidationError is 422
**Insight:** `platform/errors.ts` `ValidationError` maps to 422 and the global Zod handler also answers 422; there is no 400 or 409 class. Spec "400"s for body validation therefore come out as 422.
**Rule:** ALWAYS throw `new AppError(code, msg)` (default 400) for a semantic 400 and a local `AppError(..., 409)` for conflicts — because the named classes don't carry those statuses.
**Evidence:** `server/src/modules/agents/service.ts` → `assertWorkspaceSkills()` | `server/src/modules/skills/errors.ts` → `ConflictError`

### 2026-11-26 — Sort agent_skills by order then skill_id
**Insight:** `agent_skills.order` is not unique (`linkSkill` can create ties), so ordering by `order` alone makes prompt order and `agent_versions.config.skills` nondeterministic.
**Rule:** ALWAYS order links by `order, skill_id` and bump the agent version inside the relink transaction comparing (id, order) before/after — because ids alone miss order-only changes and a post-write re-read races.
**Evidence:** `server/src/modules/agents/repository.ts` → `relink()` | `server/src/modules/reviews/repository/skill.repo.ts` | test `agents-skills.it.test.ts`

### 2026-11-26 — Conventions state lives in accepted + rejected_at + details jsonb
**Insight:** The user required minimal schema change, so migration 0012 only ADDs `conventions.details` (jsonb: evidence[] with lines, category, bad_example, scan meta, skill_ids) and `rejected_at`; there is no status column and no scans/convention_skills table. pending = `!accepted && rejected_at IS NULL`; the scan header and the "in skill" badge are derived from `details`.
**Rule:** ALWAYS derive status via `deriveStatus()` and read/write `details` only through `ConventionsRepository` (Zod-parsed, tolerant) — because a new column or table was explicitly rejected and `evidence_path`/`evidence_snippet` must keep mirroring `details.evidence[0]` for older readers.
**Evidence:** `server/src/modules/conventions/repository.ts` → `parseDetails()`, `detailColumns()`, `replacePending()` | `helpers.ts` → `deriveStatus()`, `latestScan()` | migration `0012_thick_blackheart.sql`

### 2026-11-26 — Conventions scan has no unindexed fallback by decision
**Insight:** Walking the clone when repo-intel has no rank would need `walkClone` from `repo-intel/pipeline` (forbidden: repo-intel is read only through its facade) or a new facade method; the user chose neither.
**Rule:** NEVER add a clone-walk fallback to `ConventionsService.scan()` without asking — because the agreed behaviour is 422 "Repo is not indexed yet" when `getConventionSamples()` returns [].
**Evidence:** `server/src/modules/conventions/service.ts` → `scan()` | test `conventions.it.test.ts` "422s when the repo is not cloned, then when it is not indexed"

### 2026-11-26 — [REVIEW NEEDED] The conventions feature model defaults to an OpenAI model
**Insight:** `FEATURE_MODELS.conventions` defaults to `openai / gpt-5.4`; a workspace with only an OpenRouter key (the local dev setup on 2026-11-26) fails every scan in `container.llm('openai')` until Settings → Feature Models → Conventions is switched to an OpenRouter model.
**Rule:** ALWAYS check `/settings/secrets-status` and the `conventions` feature model before testing a live scan — because the failure is a config error, not a bug in the extractor.
**Evidence:** `server/src/vendor/shared/contracts/platform.ts` → `FEATURE_MODELS` | `server/src/modules/conventions/routes.ts` → `model.resolve`
> **Update 2026-11-26:** the user asked for no hard failure: conventions now resolve through `pickAvailableLLM()` (`settings/feature-models.ts`), falling back OpenRouter → OpenAI → Anthropic on a missing key; only when none has a key does the scan fail. Test `feature-model-fallback.test.ts`.

### 2026-11-26 — Fall back across LLM providers on ConfigError only
**Insight:** `container.llm(provider)` throws `ConfigError` (HTTP 500) when that provider's key is missing, and that is the only signal of "no key"; network/auth errors are different classes. A system feature can therefore try providers in order by catching just `ConfigError`.
**Rule:** ALWAYS resolve a system feature's LLM via `pickAvailableLLM(resolveFeatureModel(...), p => container.llm(p))` and keep each provider's fallback model in `FALLBACK_FEATURE_MODELS` — because swallowing other errors would hide real outages, and a provider switch needs its own model id (an OpenAI id is not valid on OpenRouter).
**Evidence:** `server/src/modules/settings/feature-models.ts` → `pickAvailableLLM()`, `FALLBACK_FEATURE_MODELS` | `server/src/platform/container.ts` → `buildLlm()` | test `feature-model-fallback.test.ts`

### 2026-11-26 — Wrap repo content in non-review LLM prompts yourself
**Insight:** `INJECTION_GUARD` is private to `reviewer-core/src/prompt.ts` (and must not be touched), so features outside the review engine get no guard unless they add one; only `wrapUntrusted` is re-exported via `platform/prompt.ts`. Skill bodies also reach the review prompt UNwrapped, so repo code inside them needs a fence longer than any backtick run.
**Rule:** ALWAYS wrap repo content with `wrapUntrusted()` plus a feature-local guard (e.g. `EXTRACTION_INJECTION_GUARD`) and fence skill-body code with `codeFence()` — because sampled files include AGENTS.md/CONTRIBUTING.md and a stray ``` would turn code into reviewer instructions.
**Evidence:** `server/src/modules/conventions/prompt.ts` → `EXTRACTION_INJECTION_GUARD`, `buildExtractionUserPrompt()` | `helpers.ts` → `codeFence()`, `ruleBlock()`

### 2026-11-26 — Cross-module atomic writes: build tx-bound repositories through the container
**Insight:** `SkillsRepository` and `ConventionsRepository` take a `DbExecutor` (`Db | DbTx` from `db/client.ts`); on a transaction handle their own `db.transaction()` calls become savepoints, so the conventions UnitOfWork can write skills + skill_versions + conventions.details atomically without importing the skills module.
**Rule:** ALWAYS give a module UoW a factory from the composition root (`container.skillsRepoOn(tx)`) and construct repositories on the `tx` — because importing another module's repository breaks onion §3 and `db.transaction` in a service breaks §8.
**Evidence:** `server/src/modules/conventions/repository.ts` → `DrizzleConventionsUnitOfWork` | `platform/container.ts` → `skillsRepoOn()` | test `conventions.it.test.ts` "UnitOfWork: a failure after the skill insert rolls back the skill and the mark"

### 2026-11-26 — Merge into a skill guards the slow LLM call with expectedVersion
**Insight:** The `ConventionMergeCheck` call runs outside the transaction (seconds), so `SkillsRepository.update` got an internal `expectedVersion`: under the row lock a different version throws 409 "Skill changed while merging"; `evidenceFiles` is also internal-only (the Zod `UpdateSkillInput` strips both from the public PUT).
**Rule:** ALWAYS pass `expectedVersion: skill.version` (read before the model call) when writing a body computed from an earlier read — because otherwise a human edit saved during the call is silently overwritten.
**Evidence:** `server/src/modules/conventions/service.ts` → `mergeIntoSkill()` | `skills/repository.ts` → `update()` | test `conventions.it.test.ts` "merge: 404 … 409 when the skill changed meanwhile"

### 2026-11-26 — Agent suggestions score in skills/helpers; CATEGORY_KEYWORDS overlap ordinary words
**Insight:** `GET /skills/:id/agent-suggestions` is code-only: `rankAgentSuggestions()` mixes category (0.4), type (0.3), keywords (0.3; 0/0.3/0.7 when the skill has no category) with values from `skills/constants.ts`; categories come from `conventions.details.category` where `skill_ids` contains the skill, read via the `AgentSuggestionSignals` port. Category words like `handling`, `type`, `name`, `design` are common in descriptions, so an agent can score a category hit and a keyword hit from one word.
**Rule:** ALWAYS compute test expectations against `CATEGORY_KEYWORDS` and `SUGGESTION_STOP_WORDS` (trailing -s/-es stripped, fenced code ignored) and change weights only in `constants.ts` — because two of my first expected scores were wrong on exactly this overlap, and the user fixed the keyword lists in plan decision F16.
**Evidence:** `server/src/modules/skills/helpers.ts` → `scoreAgentForSkill()`, `rankAgentSuggestions()` | `repository.ts` → `DrizzleAgentSuggestionSignals` | tests `skills-helpers.test.ts` "rankAgentSuggestions…", `skills.it.test.ts` "GET /skills/:id/agent-suggestions…"

### 2026-11-26 — The markdown fence rule lives in two modules; keep them in step
**Insight:** `conventions/helpers.ts` `markdownSections()` and `skills/helpers.ts` `stripCodeFences()` both scan fences line by line (close = same char, at least as long, no info string); a regex version (`^\1$`, lazy) ate the text between two blocks when the closing fence was longer. Skills keeps its own copy because importing the conventions module from skills breaks onion module boundaries.
**Rule:** ALWAYS change both scanners together (skills also accepts any indent and treats an unclosed fence as running to the end) and NEVER go back to a regex — because fences with different lengths or list indentation silently leak code into suggestion keywords or mis-split sections.
**Evidence:** `server/src/modules/skills/helpers.ts` → `stripCodeFences()` | `conventions/helpers.ts` → `markdownSections()` | test `skills-helpers.test.ts` "a longer closing fence closes; text between two blocks survives"

### 2026-11-27 — Skill import exists only as disabled menu items
**Insight:** "Import from file / URL / Community" on the Skills page are disabled "soon" items, and no server route imports a skill; `SkillSource` includes `imported_url` but nothing writes it, so every UI- or API-created skill is `source: manual` (or `extracted` from conventions).
**Rule:** NEVER plan a task step that relies on importing a skill — because there is no import path; create the skill via `POST /skills` (Create from scratch), or build the import feature first.
**Evidence:** `client/src/app/skills/_components/AddSkillMenu/constants.ts` → `IMPORT_ITEMS` | `server/src/vendor/shared/contracts/knowledge.ts` → `SkillSource` | `server/src/modules/skills/routes.ts`

### 2026-11-27 — Do the SSRF IP check inside the https socket lookup
**Insight:** Validating a URL's resolved IP and then calling `fetch` resolves DNS twice, so a rebinding host can pass the check and connect to 169.254.169.254; `SafeHttpTextFetcher` passes its own `lookup` to `node:https.request`, so the address that is checked is the address that is connected, and every redirect hop goes through `assertImportableUrl()` again.
**Rule:** ALWAYS route user-supplied outbound URLs through `container.textFetcher` (or the same lookup-hook pattern) — because a pre-flight `dns.lookup` + global `fetch` leaves a TOCTOU gap and follows redirects unchecked.
**Evidence:** `server/src/adapters/http/safe-fetch.ts` → `publicOnlyLookup`, `isPrivateAddress()`, `SafeHttpTextFetcher.fetchText()` | test `skills-import.test.ts` "safe-fetch — SSRF rules"

### 2026-11-27 — The skill injection scanner lives in reviewer-core
**Insight:** skills (write + enable gate), agents (link gate) and reviews (`loadPromptSkills` filter) all need `scanSkillBody()`; a module-local copy would force a cross-module import, so it sits in `reviewer-core/src/skill-safety.ts` and is exported through its `index.ts`. A flagged write switches the skill off in `SkillsRepository` (under the row lock), so conventions create/merge get the same rule.
**Rule:** ALWAYS bump `SKILL_SCANNER_VERSION` when a rule changes — because `effectiveSkillSafety()` trusts a stored `skills.safety` only for the current version and rescans older ones on read.
**Evidence:** `reviewer-core/src/skill-safety.ts` → `scanSkillBody()`, `effectiveSkillSafety()` | `server/src/modules/skills/repository.ts` → `insert()`, `update()`, `restore()` | `agents/service.ts` → `assertNotFlagged()`

### 2026-11-30 — Prompt logs are allowlisted metadata; verbose needs dev + loopback
**Insight:** `assemblePrompt()` now returns content-free `meta` (section sizes/order/status as closed enums); `reviewPullRequest` fires injected `onPromptBuilt` before each LLM request and `reviews/prompt-log.ts` turns it into `prompt.assembled` (info) / `prompt.sections` (debug, verbose only). NODE_ENV=development alone does not prove a local run, so `config.promptLogVerbose` also requires a loopback `API_HOST` (Docker/remote binds 0.0.0.0). Provider retries reprompt inside `completeStructured`, so one `runId:phase:chunkIndex` = one logical request.
**Rule:** NEVER pass prompt/diff/spec text, errors or whole objects to the logger — add fields to the allowlist builders only, with numbers or closed unions; tokens are `chars/4` estimates, labelled as such.
**Evidence:** `server/src/modules/reviews/prompt-log.ts`; `server/src/platform/config.ts` → `promptLogVerbose`; `reviewer-core/src/prompt-meta.ts`

### 2026-12-01 — Derive PR-file read endpoints from persisted rows, not GitHub
**Insight:** `PullsService.get()` refetches the PR from GitHub and calls `store.replaceFiles` / `replaceCommits` on every detail request (falling back to `listFiles` offline), so the persisted `pr_files` are already fresh whenever the client has the detail loaded.
**Rule:** ALWAYS build secondary per-PR read endpoints (e.g. smart-diff) on `store.findPull(ws, id)` + `store.listFiles(prId)` — because a second GitHub call doubles latency and rate-limit use for no fresher data.
**Evidence:** `server/src/modules/pulls/service.ts` → `PullsService.get()`
> **Update 2026-12-02:** The ALWAYS above is too broad. Reuse persisted `pr_files` only when their revision is guaranteed: `replaceFiles` (delete + insert, no transaction) and `updateDetail` (does not touch `head_sha`) leave `pr_files` possibly newer than `pull_requests.head_sha`. Stamp the files' revision atomically with the rows and read both in one transaction before relying on them (evidence: `pulls/repository.ts` → `replaceFiles()`, `updateDetail()`; `reviews/diff-loader.ts` → `diffFromPrFiles()`).

### 2026-12-01 — Findings are not tied to the commit they reviewed
**Insight:** `reviews` and `findings` have no `head_sha` (only `pull_requests.head_sha` and `pr_intent.head_sha` exist; `agent_runs` has none), and `GET /pulls/:id/reviews` returns every historical run, so after a push old findings can't be told apart from current ones.
**Rule:** ALWAYS gate or ground findings against the current patch before anchoring them to diff lines (or add an additive `reviews.head_sha` written in `insertReviewWithFindings`) — because line numbers from an older commit silently point at the wrong code.
**Evidence:** `server/src/db/schema/reviews.ts` → `reviews`, `prIntent` | `server/src/modules/reviews/run-executor.ts` → `markReviewed(pull.id, pull.headSha)`
> **Update 2026-12-02:** Grounding is not a substitute for a SHA gate. Inline findings need both: `review.head_sha` equal to the rendered revision (the SHA actually diffed, including the persisted-patch fallback in `loadDiff()`; NULL = never inline), plus anchor grounding against the current patch as an extra check.

### 2026-12-02 — Pick the latest review per agent among kind='review' only, before the SHA filter
**Insight:** `reviews.kind` is `'summary' | 'review'`; a plain `DISTINCT ON (agent_id) … ORDER BY created_at DESC` lets a newer summary hide that agent's findings, and filtering by SHA first would resurrect an older review's findings.
**Rule:** ALWAYS select "latest per agent" with `kind = 'review'`, NULL `agent_id` as its own bucket, `created_at DESC, id DESC`, then apply the `head_sha` gate — because the client (`selectRelevantFindings`, client/INSIGHTS.md) mirrors this exact rule and the two must not diverge.
**Evidence:** `server/src/modules/smart-diff/repository.ts` → `findFiles()` | test `smart-diff.it.test.ts` → "finding_lines: only open findings of the latest SHA-matched review per agent"
> **Update 2026-12-02:** "NULL as its own bucket" is ambiguous and the two sides diverged: `DISTINCT ON (r.agent_id)` (smart-diff `repository.ts` → `findFiles()`) groups ALL NULL agent_ids into ONE bucket, while client `latestReviewPerAgent()` keys `agent_id ?? own:${id}` (one bucket per review). Latent today (every new review has `agent.id`; NULL-agent rows are legacy with `head_sha` NULL), but test NULL keys on both sides whenever a mirrored DISTINCT ON is written. Found by Stage 3 plan-verifier + architecture-reviewer.
> **Update 2026-12-02:** resolved — semantics = all NULL agents share ONE bucket (`DISTINCT ON` behaviour, approved); client aligned, pinned by smart-diff.it.test "NULL-agent reviews share ONE bucket".

### 2026-12-05 — Read index state and rows in one REPEATABLE READ transaction; reindex writes are not atomic
**Insight:** A full reindex deletes rows, re-inserts them, replaces rank/facts and upserts `repo_index_state` LAST, as separate statements. Reading the state row and the data in separate queries can pair a new sha with old rows; one `db.transaction(..., {isolationLevel:'repeatable read', accessMode:'read only'})` fixes that (read the state first: the snapshot starts at the first query), but a read DURING an in-progress reindex can still see emptied tables under the old state row.
**Rule:** ALWAYS take `index_sha`/`indexed_at` from the same snapshot as the data (`readBlastSnapshot`) and document the in-progress window as a limitation — because only a pipeline change (marker row or atomic swap) could close it.
**Evidence:** `repo-intel/repository.ts` → `readBlastSnapshot()` | test `repo-intel-blast.it.test.ts` "snapshot consistency"

### 2026-12-05 — A truly read-only PR lookup needs its own route: the PR list and detail endpoints sync GitHub
**Insight:** `GET /repos/:id/pulls` (`PullsService.list`) syncs from GitHub, upserts and backfills diff stats, and `GET /pulls/:id` refreshes detail; both mutate the local DB. A client that must stay read-only (MCP `get_blast_radius`, `readOnlyHint:true`) cannot resolve number → id through them.
**Rule:** ALWAYS address read-only PR features by repo id + PR number (`GET /repos/:id/pulls/:number/<x>`) reading only persisted rows, and return 404 for an unsynced PR — because that is the only way to avoid the sync side effects.
**Evidence:** `modules/blast/routes.ts`, `modules/blast/repository.ts` → `find()` | test `blast.it.test.ts` (GitHub proxy never touched)

### 2026-12-09 — A min(1) on a body path makes Zod answer 422 before the service can answer 400
**Insight:** `SaveContextDocumentInput.path` had `.min(1)` while spec AC-26 required an empty path to give 400 `invalid_context_path`; the global Zod handler rejects an empty string with 422 first, so the locked acceptance test failed for the wrong layer. It was caught only because the test-writer asserted the exact status.
**Rule:** ALWAYS decide which layer owns an input refusal before locking tests — keep the contract loose (`max` only) when the spec's status code belongs to the service, because a stricter schema changes 400 into 422 (both vendor/shared copies must change together).
**Evidence:** `server/src/vendor/shared/contracts/project-context.ts` → `SaveContextDocumentInput`; test `server/test/project-context-save.it.test.ts` "AC-26"

### 2026-12-09 — Put `createXService(container)` in routes.ts or wiring.ts, not service.ts
**Insight:** a factory exported from `service.ts` pulls `platform/container` and the concrete repository into the application layer (architecture review F1).
**Rule:** ALWAYS build the service from the container in `routes.ts` (or a module `wiring.ts`) and have `app.ts` import it from there — because services take ports by deps object and must not know the Container or the Drizzle repository.
**Evidence:** `server/src/modules/onboarding/wiring.ts` → `createOnboardingService()`

### 2026-12-09 — "Sources unavailable" banner must follow source statuses, not the LLM outcome
**Insight:** The brief UI showed "Some sources were unavailable" whenever `coverage.llm === 'failed'`, which blamed sources for a model failure and hid real missing/skipped sources.
**Rule:** ALWAYS drive the sources banner from `brief.sources[].status` (missing|stale|degraded|skipped) and keep the LLM-failure banner on `coverage.llm` — because the two causes are independent and users act on them differently.
**Evidence:** `client/.../PrBriefCard/PrBriefCard.tsx` → `UNAVAILABLE_SOURCE_STATUSES`; test `PrBriefCard.sources.test.tsx`

## Tool & Library Notes

### 2026-11-25 — Keep dependency-cruiser rule regexes flat and unanchored for pnpm
**Insight:** depcruise refuses the whole config with "has an unsafe regular expression. Bailing out." when a `to.path` holds nested quantifiers like `(\.pnpm/[^/]+/node_modules/)?`; under pnpm, packages resolve to `node_modules/.pnpm/<pkg>@<ver>/node_modules/<pkg>/…`, so `^node_modules/drizzle-orm` never matches.
**Rule:** ALWAYS match packages as unanchored `node_modules/(drizzle-orm|openai|…)/` and set `tsPreCompilationDeps: true` to see `import type` edges (exempt with `dependencyTypesNot: ['type-only']`) — because anchored patterns silently pass every import and nested groups abort the run.
**Evidence:** `.claude/skills/onion-architecture/templates/dependency-cruiser.example.cjs` → `pkg()`; `./node_modules/.bin/depcruise src --config <template> --output-type err`

### 2026-11-25 — A response schema with .default() rewrites the reply
**Insight:** `fastify-type-provider-zod`'s serializer parses the handler result with the response schema, so `schema.response[200]: Settings` would inject every `.default()` (theme, density…) into `GET /settings` and 500 on a stored value that no longer validates.
**Rule:** ALWAYS add a response schema only when the contract matches the returned shape exactly (no `.default()`/transforms), e.g. `SecretsStatus`, `ConnTestResult` — because otherwise the schema silently changes the API output.
**Evidence:** `src/modules/settings/routes.ts` → `/settings/secrets-status`, `/settings/test-connection` | `@devdigest/shared` → `SettingsKnown`

### 2026-11-26 — Detect unique violations through the Drizzle error cause chain
**Insight:** Drizzle 0.45 wraps driver errors in `DrizzleQueryError`; the postgres-js error with `code === '23505'` sits on `.cause`, so a top-level `err.code` check never sees the conflict and the route returns 500 instead of 409.
**Rule:** ALWAYS walk `err.cause` when mapping pg error codes — because the wrapper hides `code` on the outer error.
**Evidence:** `server/src/modules/skills/helpers.ts` → `isUniqueViolation()` | test `skills.it.test.ts` duplicate name → 409

### 2026-11-26 — [REVIEW NEEDED] zod 3 .partial() suppresses .default()
**Insight:** `CreateSkillInput.partial()` wraps defaulted fields in `ZodOptional`, so a missing key stays `undefined` and `PUT {}` does not reset description/type to defaults — the desired behaviour for patches, but it may change under zod 4.
**Rule:** ALWAYS keep the it-test asserting `PUT {}` leaves fields untouched when upgrading zod — because patch semantics depend on this zod 3 behaviour.
**Evidence:** `server/src/vendor/shared/contracts/knowledge.ts` → `UpdateSkillInput` | test `skills.it.test.ts`

### 2026-11-27 — A new value in a Drizzle text enum needs no migration
**Insight:** `skills.source` is `text('source', { enum: [...] })`: the enum is TypeScript-only, there is no CHECK constraint, so adding `imported_file` made `pnpm db:generate` print "No schema changes"; only the Zod `SkillSource` contracts (both copies) gate the value.
**Rule:** ALWAYS add a new source / type value to the schema enum AND both `vendor/shared` contracts, and do not expect a migration — because the DB accepts any text and only the contract rejects unknown values.
**Evidence:** `server/src/db/schema/skills.ts` → `source` | `vendor/shared/contracts/knowledge.ts` → `SkillSource` | `pnpm db:generate`

### 2026-11-29 — Read the zod skill as Zod 3, not v4
**Insight:** `.claude/skills/zod` cites Zod v4 / Zod Mini sources, but server, client and reviewer-core pin `zod@^3.25` and all imports are `from 'zod'` (v3 API); the same applies to the client copy of `vendor/shared`.
**Rule:** ALWAYS write contracts with the Zod 3 API and skip v4-only rules such as `perf-zod-mini` — because v4 syntax would not match the default `zod` import and would break both contract copies.
**Evidence:** `server/package.json` → `zod`; `.claude/skills/zod/SKILL.md` → Sources; `.claude/agents/implementer-backend.md` → `## Skills`

### 2026-12-01 — Merged "intent layer" was only Stage A+B: no route, so the UI showed "Couldn't load the intent"
**Insight:** The M3 commits on main held contracts, migration, helpers, ports and SSRF adapters but no `IntentService`/routes/wiring, while the client hook already called `GET /pulls/:id/intent`; the 404 surfaced as the generic engine-error card. `git log --all -S"IntentService"` and `git ls-tree` per branch proved it was never committed (not lost in a stash/dangling commit).
**Rule:** ALWAYS check that every client hook path has a server route (`grep` the path in `modules/*/routes.ts`) before merging a staged feature, and tick plan stages only when committed — because a half-merged layer looks complete in the UI code.
**Evidence:** `server/src/modules/intent/{service,routes,repository}.ts` | `Container.intentService` | live check: `POST /pulls/:id/intent/regenerate` → 200, run trace `intent.cached=false`

### 2026-12-01 — Intent must never fail a run; cache key excludes head sha on purpose
**Insight:** `ReviewRunExecutor` derives intent once before the agent loop inside try/catch (logs "Intent unavailable — continuing without it"); `IntentService.ensure` dedupes concurrent derivations per (workspace, PR) and treats cache as `head_sha` match AND `input_hash` match (hash covers title/body/branch/commits/files/model/allowlist/prompt version, not issue or doc content) so only Regenerate refreshes linked-source edits.
**Rule:** ALWAYS keep intent errors non-fatal in the executor and map them to `intent_llm_unavailable` (400) / `intent_failed` (502) only on the explicit Regenerate route — because a cheap-classifier outage must not block a review.
**Evidence:** `modules/reviews/run-executor.ts` → `this.intent.ensure`; `modules/intent/service.ts`; `test/intent-service.test.ts`

### 2026-12-01 — Bare `#NNNN` in a dependabot body is another repo's issue
**Insight:** Release notes in dependency-bump PRs mention upstream issues (`#6620`), which `extractIssueRefs` treats as same-repo issues, so up to 3 `getIssue` calls fail per PR and show as failed sources (harmless: only direct failures lower evidence).
**Rule:** Do not count non-direct failed issue sources against evidence; if noise matters, drop bare `#N` refs found inside `<details>`/blockquote blocks in `extractIssueRefs`.
**Evidence:** PR CookBook_fool#15 sources → `AlenaMushko/CookBook_fool#6620 failed fetch_failed direct=false`

### 2026-12-08 — Review integration tests reach real providers through server/.env, so derived-intent text is nondeterministic
**Insight:** `buildApp` with `llm: { openai: mock }` still lets the intent classifier use `pickAvailableLLM`, which picks a real provider when keys exist in `server/.env`; the `## Derived intent` block then differs on every run and costs tokens. Comparing whole prompts of two runs fails intermittently (AC-29 failed once in the acceptance runner and passed on reruns).
**Rule:** ALWAYS strip the `## Derived intent` block (or mock every provider) when an integration test compares prompts or message lists across runs — because the block comes from a live LLM, not from the mock under test.
**Evidence:** `server/test/project-context-run.it.test.ts` → `withoutIntent`; `server/src/platform/container.ts` → `pickAvailableLLM`
> **Update 2026-12-09:** recurred in the project-context-edit final gate (locked F002 AC-29, 27 s run, a stray blank line left between the PR description and the diff after `withoutIntent` stripped the intent block in only one of the two runs); the standalone rerun passed 15/15 and the same-state runner rerun 162/162. A one-off red here is this flake; relock or isolate the test from real providers only with the user.

### 2026-12-09 — Drizzle: decode `now()` with mapWith; setWhere reads the existing row
**Insight:** a raw `sql\`now()\`` in a select comes back as a string with postgres-js, and in `onConflictDoUpdate({ setWhere })` a `${table.col}` reference resolves to the existing row, so a claim condition needs no prior SELECT.
**Rule:** ALWAYS decode DB-clock values with `sql<Date>\`now()\`.mapWith(<timestamptz column>)` and put lease/cooldown predicates in `setWhere` — because it keeps claim and decision in one statement on the DB clock.
**Evidence:** `server/src/modules/onboarding/repository.ts` → `readRow()`, `claim()`

## Recurring Errors & Fixes

### 2026-12-02 — [REVIEW NEEDED] reviews.it.test "finding actions" flakes with empty reviews
**Insight:** `finding actions: accept, dismiss` failed once with `reviews[0]` undefined and passed 2/2 on re-run; `POST /pulls/:id/review` is fire-and-forget and the test waits only for `waitForPrRuns` (run status), so the review insert can land after the wait returns.
**Rule:** ALWAYS re-run a lone `reviews.it.test.ts` failure once before blaming the change, and when touching this test wait for the review row, not only the run status — because run status can settle before `insertReviewWithFindings` commits.
**Evidence:** test `reviews.it.test.ts` → "finding actions: accept, dismiss" | helper `waitForPrRuns()` | `verify.py run --checks integration` (stage0b, 1 failed / 85 passed)
> **Superseded 2026-12-02:** root cause was NOT a late review insert (the review row always commits before the run turns `done`). `waitForPrRuns()` returned silently after its 10s timeout while the run was still `running` (5/72 runs under 6× parallel load; cold Testcontainers runs take 8–9s). Fixed in `server/test/helpers/runs.ts` → `waitForPrRuns()`: 60s and throws on timeout; assertions unchanged. See "Make test wait helpers throw on timeout".

### 2026-12-02 — Dev DB after the 0012/0013 merge: record 0013 instead of resetting
**Insight:** a dev DB that ran the pre-merge 0012/0013 already has `skills.safety`, `conventions.details/rejected_at`, but `drizzle.__drizzle_migrations` lacks `0013_nappy_jack_power`; the migrator applies every journal entry newer than the last `created_at`, so `pnpm db:migrate` fails on 0013 "column already exists" and rolls back.
**Rule:** ALWAYS back up (`pg_dump -Fc`), confirm the 0013 columns exist with matching types, then insert the 0013 row (hash = `shasum -a 256` of the .sql file, `created_at` = journal `when`) and run `pnpm db:migrate` — because this keeps local data, while a reset loses it.
**Evidence:** `server/src/db/migrations/meta/_journal.json` → `0013_nappy_jack_power` `when` 1796067070480 | `pnpm db:migrate` then applied only `0014_black_randall_flagg`

### 2026-12-03 — Seeded PR needs `files_head_sha` / `reviews.head_sha`, or Smart Diff never shows

**Insight:** The Smart Diff gate shows Smart order and inline findings only when `smart-diff.head_sha` (= `pull_requests.files_head_sha`) equals the PR head. `db/seed.ts` PR #482 is never refreshed from GitHub (offline demo repo), so without the proof the demo PR showed "Original order" + a notice. A single slow LLM call (observed: one `deepseek-v4-flash` pass, 134k output tokens, 15 min, run still `done`) can look like a hung run — the run trace (`run_traces.trace.log` / `stats`) tells them apart.

**Rule:** ALWAYS give every seeded PR a `files_head_sha` equal to its `head_sha` (and its seeded review a `head_sha`) — because an unproven revision fails safe to Original order. Before calling a run "stuck", read `agent_runs` + `run_traces` for that run id.

**Evidence:** `server/src/db/seed.ts` (PR #482); run `4616f417…` `duration_ms=914171`, `tokens_out=134876`, log "Reviewing all files in one pass" 23:56:35 → 00:11:47.

### 2026-12-08 — cancelRun: runBus.complete() clears the cancel flag, so a live runner finishes as done and overwrites cancelled
**Insight:** `ReviewService.cancelRun` marks the run cancelled and calls `runBus.complete()`, which deletes the cancel flag; the executor never sees the cancel and later writes `done`. F002 re-arms with `runBus.cancel(runId)` after `complete()`; for an orphaned run (no live runner) nothing clears that flag again.
**Rule:** ALWAYS re-check who clears a flag you re-arm after a bus `complete()` — because the orphaned-run case leaves the id in the cancelled set for the process lifetime.
**Evidence:** `server/src/modules/reviews/service.ts` → `cancelRun`; `server/src/platform/sse.ts` → `complete`; test `project-context-run.it.test.ts` "AC-32 a cancelled run keeps the snapshot"

### 2026-12-09 — [REVIEW NEEDED] Integration lane fails on an unhandled rejection after teardown
**Insight:** a job handler still running when an `.it` test closes the app makes `JobRunner` (unguarded `jobs` update) throw `CONNECTION_ENDED`; vitest then exits 1 even though every test passed. A test that reads `jobs.status` right after the state turns `failed` can also see `running` under load.
**Rule:** ALWAYS drain the JobRunner (await the job or poll jobs to a terminal status) before closing the app/DB in `.it` teardown, and never assert `jobs.status` without polling — because the terminal job write happens after the handler returns.
**Evidence:** `server/src/platform/jobs.ts:88`; `server/test/onboarding-lifecycle.it.test.ts` teardown; `server/test/onboarding-generate.it.test.ts` test "AC-31"

### 2026-12-09 — "Failed query" toast on a new route = dev DB missed a migration, and 5xx leaked SQL
**Insight:** the studio showed drizzle's `Failed query: select … params: <repo id>` because the running dev DB (`localhost:5433`) never had 0016 applied (migrations are not run on boot), while every test lane (Testcontainers runs all migrations) was green. The global error handler also echoed `err.message` for any 5xx, so the SQL reached the toast.
**Rule:** ALWAYS run `pnpm db:migrate` after pulling or creating a migration and before verifying a feature in the live app, and NEVER return a raw 5xx `message` to the client (generic `Internal error`, log the real one) — because tests cannot see drift in the long-lived dev DB, and driver messages carry SQL and params.
**Evidence:** `server/src/app.ts` setErrorHandler | `server/test/error-handler-internal.test.ts`

### 2026-12-09 — Compose parser must handle the inline `depends_on: [a, b]` form
**Insight:** a block-only `depends_on` parser silently returns `[]` for the flow-list form, so edges vanish with no error; a locked test of another task (AC-6) caught it, not the parser's own tests.
**Rule:** ALWAYS cover block list, block map and inline flow list for every YAML field a line-based parser reads — because the silent miss shows up two tasks later as a missing graph edge.
**Evidence:** `server/src/modules/onboarding/domain/compose.ts` → `parseComposeServices`; `server/test/onboarding-compose-internal.test.ts`

### 2026-12-09 — Reasoning-model brief fails "model request failed": hidden reasoning tokens eat max_tokens
**Insight:** The PR Risk Brief died as `llm_error` ("The model request failed") on deepseek-v4-flash: reasoning tokens count against `max_tokens`, so 1340 of 1500 went to reasoning, `finish_reason=length` cut the JSON, and with `maxRetries: 0` the plain OpenRouter error surfaced as a provider error.
**Rule:** ALWAYS size `LLM_MAX_TOKENS` for visible output plus reasoning (brief: 6000) and classify a truncated output (`finish_reason=length`) as `llm_schema`, never `llm_error` (EC-39) — because the cap is shared with hidden reasoning and a truncation is a response problem, not a provider outage.
**Evidence:** `server/src/modules/brief/constants.ts` → `LLM_MAX_TOKENS`; `server/src/modules/brief/generate.ts` → `describeLlmFailure()`; test `brief-llm-failure.test.ts`
> **Update 2026-12-10:** Same cause hit the Intent classifier: `reviewer-core/src/intent/classify.ts` → `classifyIntent()` had `maxTokens: 800` and failed with "OpenRouter structured output failed schema validation for IntentClassification" (HTTP 502 `intent_failed`); raising it to 6000 fixed it. ALWAYS check every `maxTokens` literal when a structured-output call fails with schema validation.

## Session Notes

- 2026-11-21 — M1 run cost (server: column + 4 read paths): done, unit + integration green; see "Read run cost from agent_runs.cost_usd, never re-price"

- 2026-11-25 — onion-architecture skill (rules only, enforcement not wired): template run on server/src reports 34 errors + 5 cycles as starting baseline; see "Keep dependency-cruiser rule regexes flat and unanchored for pnpm"

- 2026-11-26 — M2 Skills spec + plan written (docs/specs/m2-skills), no code; see "Skill plumbing exists end to end except the run executor"

- 2026-11-26 — M2 Skills server (migration 0011, skills module + stats, agent link checks, executor skills, seed): 262 tests green; see "Sort agent_skills by order then skill_id"

- 2026-11-26 — Conventions Extractor stage 1 server (migration 0012, conventions module scan/triage/draft/create, skills insert source+evidence_files, container.skillsRepo): 290 tests green; see "Conventions state lives in accepted + rejected_at + details jsonb"

- 2026-11-26 — Conventions Extractor stage 2 server (UoW, locked details update, merge into existing skill with code dedupe + ConventionMergeCheck + 409 on stale version): 318 tests green; see "Cross-module atomic writes: build tx-bound repositories through the container"

- 2026-11-26 — Conventions Extractor stage 3 server (GET /skills/:id/agent-suggestions, read-only port, code-only scoring): 333 tests green; see "Agent suggestions score in skills/helpers; CATEGORY_KEYWORDS overlap ordinary words"

- 2026-11-27 — Final phase (API Contract Reviewer experiment on CookBook_fool#22, pr-self-review PASS, PR description): done; see "Skill rules copied into the agent system prompt hide the skills' effect"

- 2026-11-27 — Skills safety + import (migration 0013 `skills.safety`, rule scanner in reviewer-core, 422 skill_flagged on enable/link, POST /skills/scan, SSRF-safe POST /skills/import-url, source imported_file/url stored disabled): server 399 green; see "Do the SSRF IP check inside the https socket lookup"

- 2026-11-30 — Reviewer re-run fixes: guard `git branch/tag` now a strict flag allowlist (exact flags only; `-v name` creates a branch, `-dr`/`--del` bypassed the old deny-set); `extractIssueRefs` ignores negated closing keywords (lists: only the first ref is direct); `renderIntentBlock` drops blank items

- 2026-11-30 — Merged main into homework-02: both branches had a migration 0012 (main: pr_intent; ours: conventions). Kept main's 0012, dropped our 0012/0013 and regenerated one `0013_nappy_jack_power.sql` (skills.safety + conventions.details/rejected_at); references above to "migration 0012/0013" for conventions/safety now mean 0013. A dev DB that applied the old ones needs a reset

- 2026-12-01 — Smart Diff (M3) analysis + plan only (~/.claude/plans/smart-diff-implementation-plan.md), no code; see "Findings are not tied to the commit they reviewed"

- 2026-12-02 — Smart Diff Stage 1 server (reviewer-core classifier, smart-diff module, `replaceDetailAtRevision` + SHA proof, review head_sha stamp, flaky fix): typecheck/unit 400/integration 100 green; see "Make test wait helpers throw on timeout"

## Open Questions

- 2026-11-25 — The onion template rule `routes-no-data-access` flags `new XRepository(container.db)` wiring in `routes.ts`, which onion-architecture §6 prescribes as the module composition root — change the rule or move wiring to a dedicated file? Blocks wiring depcruise into CI (context: `.claude/skills/onion-architecture/templates/dependency-cruiser.example.cjs` → `routes-no-data-access`; `src/modules/settings/routes.ts`)
- 2026-12-03 — FOLLOW-UP (out of Smart Diff scope): one non-stream OpenRouter call (`deepseek-v4-flash`, `Reviewing all files in one pass`) ran 15 min / 134k output tokens although `adapters/llm/openai.ts` wraps it in `withTimeout(60s)` (+ `withRetry`); find why the timeout did not bound it and add an overall deadline / `AbortSignal` and a `max_tokens` cap. Evidence: `agent_runs` 4616f417… `duration_ms=914171`, `run_traces.trace.stats`.
