# server — architecture

The request and DI flow and the API map are in the
[package README](../README.md); the system overview is in the
[main README](../../README.md#architecture) and the cross-package rules in the
[repo architecture](../../docs/architecture.md). This document covers what those do
not: the server's dependencies on other packages and one review run in detail.

## Dependencies on other packages

The full dependency graph and its rules are in the
[repo architecture](../../docs/architecture.md#package-dependencies). What
matters when working in the server:

- `src/vendor/shared` is the copy of `@devdigest/shared` the API validates
  against. `reviewer-core` type-checks against it too; the client has its own
  copy that must be kept in step by hand.
- `reviewer-core` is consumed as source through an alias, so its dependencies
  must be installed (`npm ci` in `reviewer-core/`) or the API fails at boot
  with `ERR_MODULE_NOT_FOUND`.
- The client reaches the server over REST and SSE only.

## One review run

Triggered by `POST /pulls/:id/review`; orchestrated by
`src/modules/reviews/run-executor.ts`.

```mermaid
sequenceDiagram
  participant UI as client
  participant API as reviews module
  participant RI as repo-intel facade
  participant CORE as reviewer-core
  participant DB as Postgres

  UI->>API: POST /pulls/:id/review (agents)
  API->>DB: create agent runs (running)
  UI-->>API: GET /runs/:id/events (SSE)
  API->>API: load PR diff
  loop each selected agent
    API->>API: resolve LLM provider for the agent's model
    opt repo-intel enabled globally and for the agent
      API->>RI: getCallerSignatures / getRepoMap / getFileRank
    end
    API->>CORE: reviewPullRequest(diff, system prompt, context slots, llm)
    CORE-->>API: grounded findings + recomputed score
    API->>DB: one transaction: complete run (if still running), insert review + findings, save trace
    API->>DB: mark PR reviewed
  end
  API-->>UI: run events, then final state
```

What to know when changing this flow:

- The server gathers context; `reviewer-core` formats it and calls the model.
  New context for the model is a new optional input slot on
  `reviewPullRequest`, filled in `run-executor.ts` from a port declared in
  `src/modules/reviews/ports.ts`.
- Agents run independently. A failed or cancelled run stores its status, error
  text and log so far and does not abort the others. If the diff cannot be
  loaded, every run in the request fails.
- A run's outcome is saved by one repository method, `saveReviewOutcome`, in
  one transaction, and only while the run is still `running`. Cancel sets a
  flag on the run bus that the executor checks again after the model answers;
  the executor, not `complete()`, clears it when the run exits.
- Repo-intel context is best-effort: an unindexed repo yields empty results and
  the review continues on the diff alone.
- Only findings that survive grounding are persisted, with the recomputed score.
- Runs left in `running` by a crash are reaped on boot, before the server
  starts listening (`src/app.ts`).

## PR intent (M3)

`src/modules/intent/` owns the `pr_intent` table. The cross-package flow is in
the [repo architecture](../../docs/architecture.md#pr-intent-in-a-review); this
section covers the module.

```mermaid
flowchart LR
  EX["reviews/run-executor.ts"] -->|"IntentSource port"| SVC["intent/service.ts<br/>IntentService"]
  ROUTES["intent/routes.ts"] --> SVC
  SVC --> DOM["intent/domain.ts<br/>parse, fit, hash input,<br/>deriveConfidence"]
  SVC -->|"IntentStore"| REPO["intent/repository.ts"]
  SVC -->|"IntentPullSource, IntentRepoLookup"| STORES["container.pullStore, repoStore"]
  SVC -->|"GitHubResolver"| GH["adapters/github/octokit.ts<br/>getIssue, listClosingIssues, getFileContent"]
  SVC -->|"CloneFileReader"| CR["platform/contained-read.ts"]
  SVC -->|"LlmResolver, FeatureModelResolver"| LLM["container.llm, settings feature-models"]
  REPO --> TBL[("pr_intent")]
```

- **Wiring.** `Container.intentService` in `src/platform/container.ts` builds
  one shared `IntentService`; the routes and the run executor use the same
  instance. The reviews module does not import from `intent/`: it declares an
  `IntentSource` port in `reviews/ports.ts`, typed with shared contracts only,
  and the top of `reviews/routes.ts` connects it to
  `container.intentService.forReview`. The dead `pr_intent` code
  that lived in the reviews repository was removed.
- **Two entry points.** `forReview` is the review step and never throws.
  `recompute` (the route) always classifies, skipping the cache and the backoff.
  `get` reads the stored record and `stale` only; it makes no LLM or GitHub
  call.
- **Cache by input hash.** The hash covers the prompt version, provider, model
  and the rendered user message, so a change to the title, body, a linked doc,
  commits, paths or the chosen model gives a new hash. A stored `ready` record
  with the same hash is reused with no LLM call.
- **Single-flight.** In-flight classifications are keyed by `prId:hash` in
  memory, so concurrent reviews of one PR share one call.
- **Failure backoff.** A failed classification is stored as `status: failed`
  with an error and no intent text. The same hash is not retried for
  `FAILURE_BACKOFF_MS` (10 minutes); a new hash or Recompute retries at once.
- **No record in two cases.** A missing LLM key (`NotConfiguredError`) and a
  failure before the classification attempt (for example a DB read) store no
  record, so no backoff starts and the intent is derived as soon as the cause is
  fixed. The run log says why.
- **Graceful degradation.** GitHub failures give fewer sources, each marked
  `fetched: false` with a note. With no token, docs come from the clone.
- **Caps.** Every author-controlled source is capped in `constants.ts`; the
  whole classification input is cut to `MAX_INPUT_CHARS`, indirect data first.
- **Risk areas.** The classification answer carries `risk_areas` (`kind` from
  `IntentRiskKind`, `label`, `paths`). The contract has no length bounds
  (strict `json_schema`), so `clampClassification` in `domain.ts` applies them:
  at most `MAX_RISK_AREAS` (5) items, labels cut to `MAX_RISK_LABEL_CHARS` (80),
  at most `MAX_RISK_PATHS` (3) paths each, duplicates (same kind and label)
  dropped. Each cited path is first cut to `MAX_RISK_PATH_RAW_CHARS` (300), has
  a trailing ` (+N/-M)` stat suffix removed, and must equal a path of the PR's
  changed files (`changedPaths`, built in `gather` from the stored file list).
  An area with no surviving path is dropped. A `failed` record stores `[]`.
- **Prompt version.** `PROMPT_VERSION` is `intent-v2` and is part of the input
  hash, so a cached `intent-v1` record no longer matches: the next review of
  that PR (or Recompute) classifies once and stores `risk_areas`. Old rows keep
  the column default `[]` until then.
- **Cost.** Each call adds to `total_cost_usd` in the upsert statement. The
  classification cost is not added to the PR list `total_cost_usd`.
- **Schema.** Migration `0018` adds columns to `pr_intent` only; `0019` adds
  `risk_areas` (`jsonb`, not null, default `[]`). `sources` is `jsonb`.

The executor runs the step as "Deriving PR intent" before the agent loop
(`run-executor.ts`), passes a `ready` record to each agent as the `intent`
slot, and stores the step in `RunTrace.intent`. A `failed` or missing record
means no prompt section. `toIntentPrompt` (`reviews/domain.ts`) maps
`risk_areas` to `{ kind, label }` for the prompt; paths stay in the record.

## Project context (M5)

`src/modules/project-context/` lists and reads a repository's documents.
`agents` and `skills` own the attachment tables. The route and env contract is
in the [server README](../README.md#project-context-m5).

```mermaid
flowchart LR
  EX["reviews/run-executor.ts"] -->|"ProjectContextReader,<br/>AgentContextDocs, SkillContextDocs"| SVC["project-context/service.ts<br/>ProjectContextService"]
  ROUTES["project-context/routes.ts"] --> SVC
  AG["agents/service.ts"] -->|"project-context/index.ts"| DOM["project-context/domain.ts<br/>globs, type, title, path rules"]
  SK["skills/service.ts"] -->|"project-context/index.ts"| DOM
  SVC --> DOM
  SVC -->|"DocFileSystem"| FS["adapters/context-docs<br/>NodeDocFileSystem"]
  SVC -->|"AgentContextUsage"| AGR
  SVC -->|"SkillContextUsage"| SKR
  AGR["agents/repository.ts"] --> T1[("agent_context_docs")]
  SKR["skills/repository.ts"] --> T2[("skill_context_docs")]
```

- **Reading.** `ProjectContextService` walks the clone through the
  `DocFileSystem` port. `NodeDocFileSystem` skips symlinks and the excluded
  directories, and refuses to read a path with a symlink anywhere in it. The
  glob matcher is an own pure function in `domain.ts`, because `path.matchesGlob`
  skips dot-directories such as `.devdigest/specs`. The listing estimates tokens
  from file size and reads only the first 8 KiB of each file to find its title.
- **Used by.** `list` also fills `used_by` and `used_by_count` on each
  document. The service declares two ports in `ports.ts`, `AgentContextUsage`
  (`contextUsage`) and `SkillContextUsage` (`enabledIds`,
  `contextPathsForSkills`); `AgentsRepository` and `SkillsRepository` satisfy
  them structurally over their own tables. The merge rule is the pure
  `usedByPath` in `domain.ts`: direct attachments plus the paths of enabled
  skills reached through enabled links, one entry per agent, sorted by name then
  id. A listing makes a fixed number of queries (four) however many documents
  it has, and none when there is no clone or no document. No table is added.
- **Wiring.** `Container.projectContextService` is shared by the routes and
  the executor, with `globs` from `AppConfig.projectContextGlobs`, the usage
  ports (`agentsRepo`, `skillsRepo`) and the clone
  commit from `git.currentHead` (null on failure). The reviews module declares
  its own ports (`ProjectContextReader`, `AgentContextDocs`,
  `SkillContextDocs`) and does not import the module. `agents` and `skills`
  import only `project-context/index.ts` (path rules) and receive the listing
  and each other's data as functions or ports wired in `routes.ts`.
- **Ownership.** `agents` writes `agent_context_docs`, `skills` writes
  `skill_context_docs`. Agent changes go through the same bump-first
  transaction and snapshot as skill links; skill changes never bump a skill
  version.
- **In the run.** `resolveProjectContext` in `run-executor.ts` runs after the
  skills step as "Resolving project context". The budget and ordering rules
  (`effectiveContextDocs`, `applyContextBudget`, `projectContextLogLine`) are
  pure functions in `reviews/domain.ts`. The documents reach `reviewPullRequest`
  as the `specs` slot (`{ path, content }[]`); the slot is omitted when no
  document was read. The failure path of a run keeps `specs_read: []`.

## PR brief (M5)

`src/modules/brief/` owns the `pr_brief` table and one structured model call.
The routes and error codes are in the [server README](../README.md#pr-brief-m5).

```mermaid
flowchart LR
  ROUTES["brief/routes.ts"] --> SVC["brief/service.ts<br/>BriefService"]
  SVC --> DOM["brief/domain.ts<br/>buildFacts, fitBriefToBudget,<br/>validateBrief"]
  SVC -->|"BriefStore"| REPO["brief/repository.ts<br/>BriefRepository"]
  SVC -->|"BriefPulls"| PS["container.pullStore"]
  SVC -->|"BriefIntentSource"| IS["container.intentStore"]
  SVC -->|"BriefBlastSource"| BS["blast/service.ts<br/>BlastService.forPull"]
  SVC -->|"BriefReviewSource"| RR["container.reviewRepo"]
  SVC -->|"BriefAttachmentSource"| AR["agents/repository.ts<br/>enabledContextAttachments"]
  SVC -->|"BriefDocReader"| PC["project-context/service.ts<br/>readForRun"]
  SVC -->|"LlmResolver, FeatureModelResolver"| LLM["container.llm, risk_brief model"]
  REPO --> TBL[("pr_brief")]
```

- **Wiring.** `Container.briefService` builds one `BriefService`. The brief
  declares its ports in `brief/ports.ts`; the container wires the real stores
  behind them. The service imports `classifyFile` and `latestReviewPerAgent`
  from `smart-diff/index.ts`. The container shares `intentStore` with the
  intent service and `blastService` with the blast routes.
- **Facts, not hunks.** `buildFacts` caps every author-controlled input
  (`BRIEF_INPUT_CAPS`) and reads only the `@@` headers of a patch
  (`newSideRanges`). `constants.ts` is in the domain ring, so it cannot import
  the M3 intent and repo-intel caps; it mirrors their values, and
  `test/brief-caps.test.ts` fails when a mirror drifts.
- **Budget.** `fitBriefToBudget` renders the prompt, measures exactly the
  messages it sends, and applies the next cut only while over
  `BRIEF_BUDGET_TOKENS`. It never refuses for size; each cut adds a `trimmed`
  value.
- **Validation.** The model output schema `BriefGeneration` has no length
  bounds; `validateBrief` clamps counts and lengths and checks every reference
  against the PR's files and hunks (the grounding rule, applied to the brief).
- **Single-flight.** In-flight generations are keyed by `workspaceId:prId` in
  memory, so a double click shares one call.
- **Degradation.** A failing blast source, a missing intent or a missing clone
  gives fewer inputs and a `missing` entry, not an error. A missing API key is
  `NotConfiguredError` (409); a failed model call is `UpstreamError` (502) and
  stores nothing; a PR without stored files is `UnprocessableError` (422).
- **Storage.** One row per PR (`pr_id` primary key, `json` holds `PrBrief`),
  upserted on each generation. The brief stores no copy of intent or blast.
- **Staleness.** `isStaleBrief` compares the stored `head_sha` with the PR's
  current head; `GET` computes it, nothing invalidates the row.

## Eval pipeline (M6)

`src/modules/eval/` owns `eval_cases`, `eval_runs` and `eval_run_results`. It
re-runs one agent over a frozen set of cases and scores the answers in code. The
routes and error codes are in the [server README](../README.md#eval-pipeline-m6).
The scoring decision is recorded in
[ADR 0003](../../docs/decisions/0003-eval-scoring-in-code.md).

```mermaid
flowchart LR
  ROUTES["eval/routes.ts"] --> SVC["eval/service.ts<br/>EvalService"]
  SVC --> DOM["eval/domain.ts<br/>validateCase, scoreCase,<br/>aggregateMetrics, regressionAlert"]
  SVC -->|"EvalCaseStore, EvalRunStore"| REPO["eval/repository.ts<br/>EvalRepository"]
  SVC -->|"FindingSource"| RR["container.reviewRepo<br/>findingForEvalDraft"]
  SVC -->|"EvalPulls"| PS["container.pullStore"]
  SVC -->|"EvalAgents"| AR["container.agentsRepo"]
  SVC -->|"EvalSkills"| SK["container.skillsService<br/>effectiveSkills"]
  SVC -->|"LlmResolver"| LLM["container.llm"]
  SVC -->|"DiffParser"| PD["container.parseDiff"]
  SVC -->|"reviewPullRequest"| CORE["reviewer-core"]
  REPO --> TBL[("eval_cases, eval_runs,<br/>eval_run_results")]
```

One suite run:

```mermaid
sequenceDiagram
  participant UI as client
  participant R as eval/routes.ts
  participant S as EvalService
  participant DB as EvalRepository
  participant C as reviewer-core
  UI->>R: POST /agents/:id/eval-runs
  R->>S: startSuiteRun
  S->>S: checks, resolve LLM, snapshot config and skills
  S->>DB: startRun (run + one pending result per frozen case)
  S-->>UI: 202 run (status running)
  loop each frozen case, in order
    S->>C: reviewPullRequest (case diff, fixed task line)
    C-->>S: grounded findings, dropped, cost
    S->>DB: saveCaseResult (pass / fail / error)
  end
  S->>DB: finishRun (metrics, cost, duration)
  UI->>R: GET /eval-runs/:id (polled while running)
```

- **Frozen snapshot.** `startRun` writes the run, its config snapshot (provider,
  model, system prompt, strategy, effective skills) and one `eval_run_results`
  row per case, each holding a copy of the case. Editing or deleting a case
  later does not change a finished run; `eval_run_results.case_id` and
  `eval_runs.agent_id` have no foreign key for the same reason.
- **Engine reuse.** Each case goes through `reviewPullRequest`, so the grounding
  gate applies unchanged. The prompt gets the case diff, the case's PR title
  and body, the agent's skills and a fixed task line. It gets no repo map,
  callers, specs, intent or memory. Case name, notes and expectations never
  enter a prompt. An eval run writes no `agent_runs`, `reviews` or `findings`.
- **One run per agent.** `eval_runs_one_running_per_agent` is a partial unique
  index on `agent_id` where `status = 'running'`; losing the race answers 409
  `eval_run_in_progress`. A run executes in the background, one case at a time;
  no transaction spans a model call. A case that throws is stored as `error`;
  a run where every case errors ends `failed` with `all_cases_failed`.
- **Scoring rule** (`domain.ts`). A prediction is a finding that survived the
  grounding gate. It overlaps an expectation when the file path is equal and
  the line ranges intersect (`end_line` defaults to `start_line`). For a
  `must_find` case, each overlapping prediction is a true positive and the case
  passes when every expectation is overlapped. For a `must_not_flag` case, each
  overlapping prediction is a false positive and the case passes when there is
  none. Other predictions are `unlabeled`. Run metrics, over the scored cases
  only: `recall` = matched `must_find` expectations / all of them; `precision` =
  TP / (TP + FP); `grounding_pass_rate` = predictions / (predictions + dropped);
  `invalid_citations` = dropped findings. A metric with a zero denominator is
  `null`.
- **Scoring limitations.** Severity, category and title are stored but never
  affect a match, so a different issue on an overlapping line counts as found.
  A nearby non-overlapping line counts as missed, and a wide range can match
  many expectations. Unlabeled predictions do not lower precision, so it is
  precision on labelled lines, not overall noise. Paths match exactly, so a
  renamed file never matches. One sample per case: model nondeterminism can
  move a metric between two runs of an unchanged config.
- **Trend and alert.** Deltas, trend, the dashboard's latest run and the
  regression alert read `suite` runs only. The alert names the metric that
  dropped most when a drop reaches 1 point (`ALERT_DROP_POINTS`); ties go
  recall, then precision, then grounding.
- **Dataset version.** A 32-bit FNV-1a hash of the sorted `id:version` lines of
  the frozen cases, so two runs on the same cases show the same value.
- **Promote** lives in `agents/service.ts` (`promote`), not here. It writes the
  recorded version's config as a new version, relinks its skills and context
  documents, and drops skills and repositories that no longer exist.

## Export to CI (M6)

`src/modules/ci/` owns `ci_installations` and `ci_runs`. It builds the files
that put one agent into a repository's GitHub Actions, opens a PR with them, and
ingests the finished runs. It makes no LLM call and has no LLM dependency. The
routes are in the [server README](../README.md#export-to-ci-m6); the user-facing
setup is [ci-export.md](../../docs/ci-export.md); the runner that executes in
CI is [agent-runner](../../agent-runner/README.md).

```mermaid
flowchart LR
  ROUTES["ci/routes.ts"] --> SVC["ci/service.ts<br/>CiService"]
  ROUTES --> ING["ci/ingest.ts<br/>CiIngestService"]
  SVC --> DOM["ci/domain.ts + workflow.ts<br/>slugs, manifest, secret scan,<br/>edits, renderWorkflow"]
  ING --> DOM
  SVC -->|"CiStore"| REPO["ci/repository.ts<br/>CiRepository"]
  ING -->|"CiStore"| REPO
  SVC -->|"CiAgents, CiSkills, CiRepos"| CONT["container.agentsRepo,<br/>skillsService, repoStore"]
  SVC -->|"YamlWriter, ZipWriter, RunnerBundle"| AD["adapters/ci/index.ts"]
  SVC -->|"CiGitHub (commitFiles, findOpenPr,<br/>openPullRequest)"| GH["container.github()"]
  ING -->|"CiActions"| OCT["adapters/github/octokit.ts"]
  ING -->|"ExternalRunWriter"| RR["container.reviewRepo<br/>insertExternalRun"]
  ING -->|"CiPulls"| PS["container.pullStore"]
```

Wiring is at the top of `ci/routes.ts`; the container supplies `ciYaml`, `ciZip`,
`runnerBundle` and `githubActions()`. GitHub is passed as a resolver, so a token
saved in Settings applies without a restart.

- **Preview, export, zip** share `CiService.buildBundle`: load the agent (404 if
  it is not in the workspace), resolve the repository by `full_name` (404 if not
  imported), refuse when another agent is installed there, read the runner
  bundle (409 if absent), then assemble `.devdigest/agents/<slug>.yaml`, one
  `.devdigest/skills/<slug>.md` per enabled skill, `.devdigest/memory.jsonl`,
  the runner and the workflow. Export and zip then apply the studio's edits
  (never to the runner), scan for credential shapes and put the full runner in.
  The preview and the export answer carry the runner as `contents: ""`.
- **One commit, then a PR.** `commitFiles` writes to `devdigest/ci` from the
  default branch; `findOpenPr` reuses an open PR. An error from GitHub that is
  not an `AppError` becomes `502 github_refused`.
- **Outdated** is a comparison, not an event: the config hash is the SHA-256 of
  the manifest and skill bodies, and an installation is outdated when its hash or
  generator version (`GENERATOR_VERSION`) differs. Export options are not part of
  the hash.
- **Refresh** (`CiIngestService.refresh`) works per installation and isolates
  failures: one error is listed in `errors` and the others still ingest. Only a
  non-`active` installation does the state check (workflow on the default branch,
  else open PR). Known GitHub run ids are skipped before any artifact call.
- **Ingest order.** `claimRun` inserts the `ci_runs` row (unique
  `github_run_id`, so a repeat refresh stores nothing), then
  `insertExternalRun` writes `agent_runs` (`source = 'ci'`, `pr_id` null) through
  the reviews module, then `linkRun`. If the second step throws, `releaseRun`
  deletes the claim so a later refresh retries.
- **Untrusted input.** Before the artifact download, a run is dropped when it is
  `skipped`, has no PR number, comes from another head repository, or is not a
  `pull_request` event. The artifact must be at most 64 KB, parse as
  `CiResultArtifact` and carry no credential-shaped text, else the run is stored
  `failed` / `invalid_artifact`. PR number, commit, link and time come from the
  Actions run, never the artifact (`ingestDecision`, `ciRunFields` in
  `domain.ts`). Why runs are pulled at all is in
  [ADR 0004](../../docs/decisions/0004-ci-runs-pulled-from-actions-api.md).
- **Octokit Actions calls.** `listCompletedWorkflowRuns` falls back to the
  repository's run list filtered by workflow path when the per-file route answers
  404 (a workflow that exists only on a branch). A 410 or 404 on the artifact
  download means expired, and the artifact counts as absent.
- **Reviews boundary.** The only change in `modules/reviews/` is
  `repository/external-run.repo.ts` and one `ReviewRepository` method. PR run
  history filters by `pr_id`, so CI runs do not show up there.

Not built here: webhook or push ingest, repository secrets, and targets other
than GitHub Actions.

## Adding a milestone module

Create `src/modules/<name>/` as a Fastify plugin, register it in
`src/modules/index.ts`, and use tables that already exist in `src/db/schema/`.
Write the spec in [`../specs/`](../specs/README.md) first. Lay the module out
inside-out (`domain.ts` → `ports.ts` → `service.ts` → `repository.ts` →
`routes.ts`) as the
[`onion-architecture` skill](../../.claude/skills/onion-architecture/SKILL.md)
describes, and run `pnpm deps:validate`.
