# Implementation Plan: Export review agent to CI (GitHub Actions)

## Requirements source
- Spec: `specs/2026-12-14-agent-ci-export.md` (SPEC-2026-12-14-agent-ci-export, AC-01…AC-66, Non-goals).
- Design: `specs/2026-12-14-agent-ci-export.design.md` (source for every client UI step).
- User answers to REVIEW round 1: Q1 = (a), Q2 = (a), Q3 = (a), Q4 accepted (A1–A12 as written; O1 = fixed path plus env `DEVDIGEST_RUNNER_BUNDLE`), Q5 accepted, R1–R6 accepted, mode multi-agent.

## Requirements
REQ-01…REQ-66 = AC-01…AC-66 of the spec, one to one. The text below is the spec's wording (EARS keywords КОЛИ/ЯКЩО/ТОДІ kept as "When/If/then").

| REQ | Statement (quoted) | Origin | Check |
|---|---|---|---|
| REQ-01 | "show an 'Add to CI' button and a 'CI' tab (after Stats) on the agent page, and a 'CI Runs' item under GLOBAL in the sidebar after 'Agent Performance'". Placement per REQ-76. | source + Q5 | RTL (AgentEditor, page), nav.ts entry |
| REQ-02 | "When the user clicks 'Add to CI' or the '+ Add repository' row, open the Export to CI modal at step Target with the stepper Target → Preview → Configure → Install and the subtitle 'Run <agent name> automatically on pull requests'" | source | RTL |
| REQ-03 | "Target cards GitHub Actions (selected, badge 'recommended'), CircleCI, Jenkins and Generic CLI, where the last three are disabled and labelled 'Coming soon'" | source | RTL (aria-disabled + text) |
| REQ-04 | "require the user to choose a repository from the connected repositories in step Target before 'Continue' is enabled" | source | RTL |
| REQ-05 | "If no repository is connected, show an empty state with a link to add a repository and keep 'Continue' disabled" | source | RTL |
| REQ-06 | "If the agent is disabled, disable 'Add to CI' with an explanatory tooltip and the export API shall respond 409" | source | RTL + `.it` route test |
| REQ-07 | "When the user enters step Preview, list exactly these files: `.devdigest/agents/<agent-slug>.yaml`, one `.devdigest/skills/<skill-slug>.md` per attached skill, `.devdigest/memory.jsonl`, `.devdigest/runner/index.js`, `.github/workflows/devdigest-review.yml`, and show the selected file's contents" (skills filtered per REQ-71) | source | `files.test.ts`, RTL |
| REQ-08 | "generate the manifest so that it validates against `AgentManifest` and carries the agent's name, provider, model, system prompt, skill slugs, strategy and current `ci_fail_on`" | source | `manifest.test.ts` (parse YAML → `AgentManifest.safeParse`) |
| REQ-09 | "If the agent has no skills, generate the manifest with an empty skills list and no skill files" | source | `manifest.test.ts`, `files.test.ts` |
| REQ-10 | "generate `.devdigest/memory.jsonl` as one JSON object per line from the workspace's memory entries with scope `global` and with scope `repo` for the chosen repository, and as an empty file when there are none" | source | `files.test.ts`, `.it` (scope filter) |
| REQ-11 | "mark only the workflow file as 'editable'; all other files shall be read-only in Preview" | source | `files.test.ts`, RTL |
| REQ-12 | "If the runner bundle is not available on the server, refuse the preview and the export with an error that names the missing bundle and how to build it, and not produce a partial file set" | source | `.it` with `MockRunnerBundleSource(null)` |
| REQ-13 | "offer in step Configure the triggers `pull_request:opened` (checked), `pull_request:synchronize` (checked) and `pull_request:reopened` (unchecked), and 'Post results as' GitHub review (default, 'recommended'), PR comment, None (exit code only), with the info box about blocking merges from the design" | source | RTL |
| REQ-14 | "If the user unchecks every trigger, keep 'Continue' disabled and show that at least one trigger is required" | source | RTL + zod `.min(1)` → 422 |
| REQ-15 | "When the Configure values change, regenerate the workflow from them" | source | RTL (preview refetch) |
| REQ-16 | "If the workflow was edited by hand and the Configure values change, ask for confirmation before overwriting the edits, and keep the edited workflow when the user declines" | source | RTL + wizard helper test |
| REQ-17 | "generate a workflow triggered only by `pull_request` with the selected activity types and never by `pull_request_target`" | source | `workflow.test.ts` |
| REQ-18 | "generate the workflow with `permissions` limited to `contents: read` and `pull-requests: write`" | source | `workflow.test.ts` |
| REQ-19 | "reference every external action by a full 40-character commit SHA (with the version in a trailing comment) and never by a tag or branch" | source | `workflow.test.ts` (regex on every `uses:`) |
| REQ-20 | "pass `OPENROUTER_API_KEY` to the runner only as `${{ secrets.OPENROUTER_API_KEY }}` in the step `env`, and never write the key or any other secret into a generated file other than that reference" | source | `workflow.test.ts`, `files.test.ts` |
| REQ-21 | "pass PR-derived values (PR number, post mode) to the runner only through step `env`, and the generated `run:` scripts shall contain no `${{ github.event.* }}` or `${{ github.head_ref }}` expressions" | source | `workflow.test.ts` |
| REQ-22 | "generate the job condition so that it is skipped for pull requests whose head repository differs from the base repository (fork PRs)" | source | `workflow.test.ts` |
| REQ-23 | "generate a step that uploads only `devdigest-result.json` as the artifact `devdigest-result`, runs even when the review step fails, and does not fail when the file is absent" | source | `workflow.test.ts` |
| REQ-24 | "generate a workflow that sets up Node 22, checks out without persisting credentials, and runs `node .devdigest/runner/index.js`" | source | `workflow.test.ts` |
| REQ-25 | "If the user edits the workflow by hand, still install the edited contents as given, without re-validating them against AC-17…AC-24, and show a notice that the edited workflow is no longer checked by DevDigest" | source | `.it` (committed contents == body.workflow), RTL notice |
| REQ-26 | "offer in step Install 'Open a PR with these files' (default, 'recommended') with the text naming the repository, the PR title 'Add DevDigest CI review' and the number of files, and 'Copy files as a zip — add them manually', plus the link 'Need help? See the GitHub Action setup docs →'" (link target per REQ-74) | source | RTL |
| REQ-27 | "When the user installs with 'Open a PR', commit the files to branch `devdigest/ci` based on the repository's default branch and open a PR titled 'Add DevDigest CI review' into the default branch, and never commit to the default branch" (base per REQ-72) | source | `.it` with `MockGitHubClient.committed/openedPrs` |
| REQ-28 | "If an open PR from `devdigest/ci` already exists, add a new commit to that branch and return the existing PR URL instead of opening a second PR" | source | `.it` |
| REQ-29 | "If `.github/workflows/devdigest-review.yml` or other generated paths already exist in the repository, overwrite them on branch `devdigest/ci` so the change is visible in the PR diff" | source | existing `commitFiles` semantics (tree layered on parent); `.it` asserts all paths committed |
| REQ-30 | "If no GitHub token is configured or the token lacks write access to the repository, fail the PR install with an error that states the missing access, while the zip option shall stay available" | source | `.it` (no token / 403), `toWriteError` unit test, RTL |
| REQ-31 | "If GitHub rejects the commit because the token cannot write workflow files, fail with an error naming the required permission (classic token scope `workflow`, fine-grained 'Workflows: write')" | source | `toWriteError` unit test, `.it` |
| REQ-32 | "If any GitHub call fails during install, show the error, record no installation, and allow retry without creating duplicate PRs" | source | `.it` (fail then retry → 1 PR, 0 then 1 installation) |
| REQ-33 | "When the user installs with the zip option, download a zip that contains exactly the previewed files at their repository-relative paths, including the edited workflow" | source | client helper test (unzip → paths/contents) |
| REQ-34 | "When an install (PR or zip) succeeds, record or update exactly one installation for the pair (agent, repository) with target GitHub Actions" | source | `.it` (twice → 1 row), unique index |
| REQ-35 | "When an install succeeds, show a success view with the PR link (PR option) and a checklist: add the repository secret `OPENROUTER_API_KEY`, add the required status check `DevDigest Review / review` in branch protection, and a warning that fork PRs are skipped and a skipped required check counts as passing on GitHub" (+ REQ-74 items) | source | RTL |
| REQ-36 | "While the install request is in progress, show its progress and prevent a second submission" | source | RTL |
| REQ-37 | "show on the CI tab the header 'CI deployment', a badge 'Active in N repos' where N is the number of installations, and one row per installation with the repository, target 'GitHub Actions', the status of the latest ingested run and its relative time, plus a dashed '+ Add repository' row" | source | RTL (fixed clock) |
| REQ-38 | "If an installation has no ingested run, show 'No runs yet' in that row instead of a status" | source | RTL |
| REQ-39 | "If the agent has no installations, show an empty state explaining CI deployment with an 'Add to CI' action, and hide the 'Active in N repos' badge" | source | RTL |
| REQ-40 | "show a 'Fail CI on' control with Critical, Warning + and Never, mapped to the agent's `ci_fail_on` values `critical`, `warning` and `never`, and persist the selection on the agent" | source | RTL (PUT `/agents/:id` body) |
| REQ-41 | "If the agent's stored `ci_fail_on` is `any`, show none of the segments as selected until the user picks one" | source | RTL |
| REQ-42 | "When 'Fail CI on' changes and the agent has installations, show a notice that the change applies to installed repositories only after 'Update CI config'" | source | RTL |
| REQ-43 | "When the user clicks 'Update CI config', for each installation, commit the regenerated manifest, skill files, memory file and runner bundle to `devdigest/ci` and open or reuse the PR, leaving the installed workflow file untouched, and report the PR URL or error per repository" | source | `.it` (no workflow path committed; per-repo error) |
| REQ-44 | "If the agent has no installations, disable 'Update CI config'" | source | RTL |
| REQ-45 | "When the user opens the CI Runs page or clicks 'Refresh' there, fetch, through the GitHub API with the user's configured token, the runs of `devdigest-review.yml` for every installation's repository and ingest every run not yet stored" | source | `.it` ingest, RTL (refresh on mount) |
| REQ-46 | "store each GitHub workflow run at most once, so repeated refreshes create no duplicates" | source | `.it` (refresh twice), unique index |
| REQ-47 | "When a completed run has a `devdigest-result` artifact, validate `devdigest-result.json` against `CiResultArtifact` and record the run with findings count, cost, duration, PR number, job URL and severity counts" | source | `ingest.test.ts`, `.it` |
| REQ-48 | "If the artifact is missing, larger than 64 KB, not valid JSON, or fails `CiResultArtifact` validation, record the run as `failed` with a reason and no findings, cost or duration taken from the artifact" | source | `ingest.test.ts`, `artifact-zip.test.ts` |
| REQ-49 | "If the artifact's `agent` does not match the installation's agent manifest name, treat the artifact as invalid per AC-48" (compared with stored `manifest_name`, REQ-70) | source | `ingest.test.ts` |
| REQ-50 | "map a run's status as: `running` while the GitHub run is not completed; `no_findings` when completed with a valid artifact and zero findings; `succeeded` when completed successfully with findings; `failed` when the job concluded with failure (gate triggered or hard failure) or per AC-48" | source | `ingest.test.ts` |
| REQ-51 | "If a GitHub run was skipped (fork PR) or cancelled, not record it" | source | `ingest.test.ts`, `.it` |
| REQ-52 | "When a run is recorded, also record an agent run with `source='ci'`, the installation's agent, the matching imported PR when one exists (otherwise none), and the cost, duration, findings count and status; the number of blockers shall be computed from the artifact's severity counts and the agent's current `ci_fail_on`" (timing per REQ-69) | source | `.it`, `ingest.test.ts` (blockers) |
| REQ-53 | "If a run with status `running` completes later, update the stored run on the next refresh instead of adding a new one" | source | `.it` |
| REQ-54 | "If the GitHub API fails for one repository during refresh, still ingest the other repositories and report the failed repository with its error" | source | `.it` |
| REQ-55 | "never ingest CI results from any source other than the GitHub API calls of AC-45" | source | code review: only `POST /ci/runs/refresh` writes `ci_runs` |
| REQ-56 | "list CI runs newest first with columns repository, PR number, agent, status, findings, cost, duration and a 'View job ↗' link to the GitHub Actions run, opened in a new tab" | source | `.it` order, RTL (`target="_blank" rel="noopener noreferrer"`) |
| REQ-57 | "page the list at 50 runs per page and offer filters by repository, agent and status" | source | `.it`, RTL |
| REQ-58 | "If there are no runs, show an empty state with a link to the agents page to add an agent to CI" | source | RTL |
| REQ-59 | "If cost or duration is unknown, show '—' instead of a number" | source | helper test |
| REQ-60 | "While a refresh is in progress, show a loading indicator and disable 'Refresh'" | source | RTL |
| REQ-61 | "If the runs cannot be loaded, show an error state with a retry action" | source | RTL |
| REQ-62 | "validate every new request body and query with zod contracts and respond 422 to invalid input before the handler; an unknown agent or installation shall produce 404" | source | `.it` route tests |
| REQ-63 | "never include the GitHub token, `OPENROUTER_API_KEY` or any other secret in generated files, the zip, API responses, server logs or stored run rows" | source | generator tests, `.it` (token string absent from responses/rows), security-reviewer |
| REQ-64 | "When a test PR is opened in a repository where the installation PR was merged and the secret is set, produce the agent's review on that PR via the runner" | source | manual |
| REQ-65 | "If that PR has a grounded CRITICAL finding and 'Fail CI on' is Critical, the `DevDigest Review / review` check shall be red" | source | manual |
| REQ-66 | "When that run is completed and the user refreshes CI Runs, show it with a working link to the GitHub Actions run" | source | manual |
| REQ-67 | One agent per repo: export or update of an agent into a repo that already has an installation of another agent returns 409 `repo_has_other_agent`, and the wizard explains it | Q1 | `.it`, RTL |
| REQ-68 | Only `provider='openrouter'` agents can be exported: the API answers 409 `unsupported_provider`, and "Add to CI" is disabled with a tooltip | Q2 | `.it`, RTL |
| REQ-69 | The `agent_runs` row (`source='ci'`) is created only when the GitHub run completes; `ci_runs` alone holds `running`; `modules/reviews` is not changed | Q3 | `.it` (running run → no agent_runs row), diff has no `modules/reviews/**` |
| REQ-70 | Store `manifest_slug` and `manifest_name` on `ci_installations`, set at first install and refreshed on update. Later installs and updates reuse the stored slug (so a rename does not leave a second yaml), and REQ-49 compares against `manifest_name` | R1 | `.it` (rename agent → update commits same yaml path) |
| REQ-71 | Skill files and manifest `skills` include only skills that are linked AND `enabled` (local-run parity) | R2 | `files.test.ts`, `.it` |
| REQ-72 | Install/update base = `repos.default_branch` of the connected repo (not client input); `findOpenPr` is called before `openPullRequest`; a 422 "already exists" from `openPullRequest` resolves via `findOpenPr`; write errors are mapped (no token / no access / workflow scope) | R4 | `.it`, `errors.test.ts` |
| REQ-73 | `scripts/dev.sh` builds the agent-runner bundle when `agent-runner/dist/index.js` is missing (non-fatal on failure), and the README documents the build | R5 | manual run of `./scripts/dev.sh --no-seed` |
| REQ-74 | The "setup docs" link points to GitHub Docs (repository secrets / required status checks). The success checklist also states that refresh needs the PAT's "Actions: read" and that the install PR's own check fails until `OPENROUTER_API_KEY` is set | R6 + O2 | RTL |
| REQ-75 | The runner bundle path defaults to `<repo root>/agent-runner/dist/index.js` (resolved from the server source location, not cwd) and can be overridden by env `DEVDIGEST_RUNNER_BUNDLE` | Q4 (O1) | `config.test` or `.it` with override |
| REQ-76 | The CI tab is added after Evals (no Stats tab exists). A new `GLOBAL` nav group holds only "CI Runs" → `/ci-runs` (no Agent Performance item exists) | Q5 | RTL / nav snapshot of items |

Assumptions A1–A12 are accepted (Q4) and are already reflected in REQ-07, 13, 16, 19, 24, 35, 43, 34, 48, 51 and 57.

## Non-goals
- NON-01: "Generators for CircleCI, Jenkins and Generic CLI (cards visible but disabled, labelled 'Coming soon')."
- NON-02: "Any change to `agent-runner` or `reviewer-core`."
- NON-03: "Push/webhook ingest, tunnels, GitHub App."
- NON-04: "Multi-run service, PR feed, MCP exposure."
- NON-05: "Per-installation 'Fail CI on', reviewing fork PRs, uninstalling from a repo."
- NON-06 (Q3): no change to `server/src/modules/reviews/**`.

## Execution mode
multi (user choice).

## Context used
- `CLAUDE.md` (root, server, client, agent-runner); `INSIGHTS.md` (root, server, client, `agent-runner/insights/INSIGHTS.md`).
- Server INSIGHTS that matter:
  - `contracts-sync` fails on edits to lines that already differ; add NEW lines only (2026-12-09).
  - `reapStaleRunningRuns` marks every `running` agent_run failed on boot, hence REQ-69 (2026-11-30).
  - Skill link == enabled (2026-11-23), hence REQ-71.
  - `@fastify/rate-limit` is off when `NODE_ENV=test`; 429 tests are `.it` with `NODE_ENV=development` (2026-12-03).
  - The `boundaries` check fails on old violations in edited files; new routes go in their own plugin (2026-11-30).
  - In a tx, use `onConflictDoNothing().returning()`, not a caught 23505 (2026-12-09).
  - `db:generate` without a TTY: only additive changes here, so no rename prompt (2026-12-09). Read the generated SQL for `--` lines.
  - fflate two-pass unzip with a size check before decompressing (2026-11-23).
  - `.it` tests use `secrets: { get: async () => undefined }` or explicit mocks, never real keys (2026-11-26 / 12-09).
- Client INSIGHTS that matter:
  - No `user-event`; use `fireEvent`.
  - `Tabs` are plain buttons.
  - ICU `{` breaks messages, so never put `${{ … }}` in `messages/*.json`.
  - A runtime import of `@devdigest/shared` must be verified in `next dev`.
  - Count `../` levels to reach `messages/en/*.json` in nested tests.
  - `FormField` labels are not linked to inputs.
  - Error-state tests: no query-level retry on HTTP errors.
  - `apiFetch` network errors have status 0.
- Root INSIGHTS: `implementer-guard` blocks `pnpm add`, so the main session installs before wave 1 and `ERR_PNPM_IGNORED_BUILDS` can be ignored. Put contract-consumer tests into the contract track's boundaries.
- Agent-runner facts (unchanged package):
  - It reads exactly one `*.yaml` in `.devdigest/agents/` (`manifest.ts` · `findManifestPath`).
  - It reads skill files `.devdigest/skills/<slug>.md` verbatim as skill bodies (`skills.ts`).
  - Env: `OPENROUTER_API_KEY`, `GITHUB_TOKEN` (also needed for the diff fetch when posting `none`), `GITHUB_REPOSITORY`, `PR_NUMBER`, `DEVDIGEST_POST_AS`, `GITHUB_EVENT_PATH` (`context.ts`, `index.ts`).
  - It writes the artifact only on success (`run.ts`).
  - It always builds an `OpenRouterProvider`.
- The code disagrees with the spec (code wins): there is no Stats tab, no GLOBAL nav and no Agent Performance item (REQ-76). `ConfigTab` already edits `ci_fail_on` (`AgentEditor/_components/ConfigTab/ConfigTab.tsx`), so the CI tab reuses the same `useUpdateAgent` hook.

## Affected modules
| Package | Path | New / modify | Reuse |
|---|---|---|---|
| contract | `server/src/vendor/shared/contracts/eval-ci.ts`, `client/src/vendor/shared/contracts/eval-ci.ts` | modify (append) | `CiFile`, `CiInstallation`, `CiExport`, `CiRun`, `CiRunStatus`, `CiResultArtifact`, `AgentManifest` (server) |
| contract | `server/src/vendor/shared/adapters.ts`, `client/src/vendor/shared/adapters.ts` | modify (append new interfaces at end) | `RepoRef` |
| server | `server/src/db/schema/ci.ts` + generated migration | modify | `agentRuns` from `schema/runs.ts` |
| server | `server/src/modules/ci/{constants,workflow,manifest,files,ingest,repository,service,routes,errors}.ts` | new | `container.agentsRepo.getById/linkedSkills`, `container.reposRepo.findByFullName` |
| server | `server/src/modules/index.ts` | modify (1 import + 1 entry) | |
| server | `server/src/adapters/github/octokit.ts`, `errors.ts`, new `artifact-zip.ts` | modify / new | `withRetry`, `withTimeout`, fflate |
| server | `server/src/adapters/runner-bundle/fs.ts` | new | |
| server | `server/src/adapters/mocks.ts` | modify | `MockGitHubClient` |
| server | `server/src/platform/{container,config,errors}.ts` | modify | `ConfigError`, `AppError` |
| client | `client/src/lib/hooks/ci.ts` (+ `hooks/index.ts` export if that file re-exports domains) | new | `api` from `src/lib/api.ts`, `useUpdateAgent` |
| client | `client/src/app/agents/[id]/page.tsx`, `_components/AgentEditor/{AgentEditor.tsx,constants.ts}` | modify | `Tabs` |
| client | `client/src/app/agents/[id]/_components/ExportCiWizard/**` | new | `ExportWizardSteps`, `Modal` (`@devdigest/ui`) |
| client | `client/src/app/agents/[id]/_components/AgentEditor/_components/CiTab/**` | new | `AutoTriggerStatus` optional, `Badge` |
| client | `client/src/app/ci-runs/{page.tsx,_components/CiRunsView/**}` | new | `AppShell`, `ErrorState`, `Skeleton` |
| client | `client/src/vendor/ui/nav.ts` | modify (new GLOBAL group) | |
| client | `client/messages/en/ci.json` (new ns `ci`), `client/messages/en/agents.json` (`editor.tabs.ci`) | new / modify | |
| repo | `scripts/dev.sh`, `README.md` | modify (main session, end) | |

## Contracts
All new zod lines are APPENDED after the `CiResultArtifact` block in BOTH `eval-ci.ts` copies, character-identical. They use only symbols both copies already define (`z`, `CiFile`, `CiInstallation`, `CiRun`, `CiRunStatus`). Do not touch line 3 (the drifted import), `CiExportInput` or `AgentManifest`.

```
CiTrigger        = z.enum(['opened','synchronize','reopened'])
CiPostAs         = z.enum(['github_review','pr_comment','none'])
CiPreviewInput   = z.object({ repo: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
                              triggers: z.array(CiTrigger).min(1).max(3),
                              post_as: CiPostAs.default('github_review') })
CiPreview        = z.object({ files: z.array(CiFile) })
CiInstallInput   = CiPreviewInput.extend({ action: z.enum(['open_pr','files']).default('open_pr'),
                                           workflow: z.string().min(1).max(65536).optional() })
CiLatestRun      = z.object({ status: CiRunStatus, ran_at: z.string().nullable(), github_url: z.string().nullable() })
CiInstallationView = CiInstallation.extend({ latest_run: CiLatestRun.nullable() })
CiAgentOverview  = z.object({ installations: z.array(CiInstallationView) })
CiUpdateRepoResult = z.object({ installation_id: z.string(), repo: z.string(),
                                pr_url: z.string().nullable(), error: z.string().nullable() })
CiUpdateResult   = z.object({ results: z.array(CiUpdateRepoResult) })
CiRunsQuery      = z.object({ repo: z.string().optional(), agent_id: z.string().uuid().optional(),
                              status: CiRunStatus.optional(), page: z.coerce.number().int().min(1).default(1) })
CiRunRow         = CiRun.extend({ repo: z.string().nullable(), agent_id: z.string().nullable(),
                                  error: z.string().nullable() })
CiRunsPage       = z.object({ items: z.array(CiRunRow), total: z.number().int(),
                              page: z.number().int(), page_size: z.number().int() })
CiRefreshRepoError = z.object({ repo: z.string(), error: z.string() })
CiRefreshResult  = z.object({ ingested: z.number().int(), updated: z.number().int(),
                              errors: z.array(CiRefreshRepoError) })
```
Each schema also gets `export type X = z.infer<typeof X>`. `CiPreviewInput` and `CiInstallInput` also get `XBody = z.input<…>` for the web hooks.

Endpoints (all in the new `ci` plugin; `getContext` → `workspaceId`; `IdParams` for `:id`):

| Method / path | Body / query | Response | Errors | Rate limit |
|---|---|---|---|---|
| POST `/agents/:id/export-ci/preview` | `CiPreviewInput` | `CiPreview` | 404 agent/repo, 409 `agent_disabled` / `unsupported_provider` / `repo_has_other_agent`, 503 `runner_bundle_missing`, 422 | 30/min |
| POST `/agents/:id/export-ci` | `CiInstallInput` | `CiExport` (`pr_url` null for `files`) | as above + GitHub write errors (below) | 5/min |
| GET `/agents/:id/ci` | — | `CiAgentOverview` | 404 | global |
| POST `/agents/:id/ci/update` | — | `CiUpdateResult` | 404, 409 `no_installations`, 503 `runner_bundle_missing` | 5/min |
| GET `/ci/runs` | querystring `CiRunsQuery` | `CiRunsPage` (`page_size` 50) | 422 | global |
| POST `/ci/runs/refresh` | — | `CiRefreshResult` | GitHub token missing → 400 `github_token_missing` | 6/min |

GitHub write errors, thrown in the service as `AppError` subclasses (`platform/errors.ts` pattern), with messages that never contain the token:
- `github_token_missing` (400): "No GitHub token configured; add one in Settings → API Keys."
- `github_no_write_access` (403): names the repo and "Contents: write / Pull requests: write".
- `github_workflow_scope` (403): "classic token scope `workflow`, fine-grained 'Workflows: write'".
- `github_error` (502).

New port interfaces, APPENDED at the end of BOTH `adapters.ts` copies, identical. Do not edit the existing drifted `GitHubClient` body.
```
interface WorkflowRunMeta { id: number; status: string; conclusion: string | null; html_url: string;
  created_at: string; run_started_at: string | null; pr_number: number | null }
type ArtifactFileResult = { status: 'ok'; content: string } | { status: 'missing' | 'too_large' | 'not_text' }
interface GitHubActionsClient {
  listWorkflowRuns(repo: RepoRef, workflowFile: string, opts: { perPage: number }): Promise<WorkflowRunMeta[]>;
  readRunArtifactFile(repo: RepoRef, runId: number, artifactName: string, fileName: string,
                      opts: { maxBytes: number }): Promise<ArtifactFileResult>;
}
interface RunnerBundleSource { /** contents, or null when the file is absent */ read(): Promise<string | null>; readonly location: string }
```

DB (server track; `server/src/db/schema/ci.ts`, then `cd server && pnpm db:generate`, never hand-edited):
- `ci_installations`:
  - add `manifest_slug text`, `manifest_name text` (nullable; the service always sets them);
  - add `uniqueIndex('ci_installations_agent_repo_uq').on(agentId, repo)` and `index('ci_installations_repo_idx').on(repo)`.
- `ci_runs`:
  - add `github_run_id bigint({ mode: 'number' })`, `agent_run_id uuid → agent_runs.id onDelete set null`, `error text`, `duration_ms integer`, `critical integer`, `warning integer`, `suggestion integer`;
  - add `uniqueIndex('ci_runs_installation_run_uq').on(ciInstallationId, githubRunId)` and `index('ci_runs_ran_at_idx').on(ranAt)`.
- Migrations are applied manually (`pnpm db:migrate`).

## Skills for implementation
| Skill | Rules that apply | Steps |
|---|---|---|
| `zod` | Schemas are both route schemas and client types; `.min(1)` on triggers gives the 422 for REQ-14; `safeParse` for untrusted artifacts (REQ-47/48); `z.input` for caller types; parse once at the edge | 1, 4, 5 |
| `onion-architecture` | The rules are listed below this table. | 3–8 |
| `fastify-best-practices` | Plugin per module registered in `modules/index.ts`. `schema: { params, body | querystring }` with the zod type provider. `config.rateLimit` per route. No hand-parsing of `req.body`. Responses are plain DTOs. | 7 |
| `drizzle-orm-patterns` / `postgresql-table-design` | Additive columns and indexes only. Unique indexes back REQ-34/46. Upsert with `onConflictDoUpdate({ target })`. In a tx, use `onConflictDoNothing().returning()` instead of catching 23505. `bigint` mode `number` for the GitHub run id. Paged list uses `limit/offset` plus `count()`. | 3, 6 |
| `unit-testing` | Pin the clock for `ran_at` and relative times. Fakes only at I/O (`MockGitHubClient`, `MockRunnerBundleSource`). Never mock pure helpers or zod. No snapshots of generated YAML (assert specific lines and regexes). A behaviour comment directly above every `expect`. `afterAll(app.close)`. | all test sub-steps |
| `frontend-ui-architecture` | `page.tsx` stays thin. Wizard and CI tab are colocated `_components/<Name>/{Name.tsx,index.ts,helpers.ts,constants.ts,Name.test.tsx}`. Data only via `src/lib/hooks/ci.ts`. Contract types from `@devdigest/shared`. All strings in `messages/en/ci.json`. Promote on the second real consumer only. Imports via `@/` and `index.ts`. | 9–12 |
| `react-best-practices` | Wizard state in one owner (a reducer in the wizard); derive `canContinue` rather than storing it; no effect-driven prop sync (regenerate the preview from an explicit Configure change handler); stable keys (file path). | 10, 11 |
| `next-best-practices` | `"use client"` only on interactive components. `/ci-runs/page.tsx` is a thin client page like the other app pages. No secrets client-side. | 10–12 |
| `react-testing-library` | Fewer, longer flow tests. Query by role and text. `fireEvent` (no user-event installed). Mock `fetch` / `api` only. Never mock own components. | 9–12 |

`onion-architecture` rules for steps 3–8:
- `routes.ts` only translates: one service call per route.
- `service.ts` imports no `drizzle-orm`, `db/schema`, `fastify` or SDK. Its constructor takes narrow deps (repository, `agentsRepo`, `reposRepo`, `github()` / `githubActions()` getters, `runnerBundle`), not the whole `Container`, so the known violation is not copied.
- Pure generators and mappers live in `workflow.ts`, `manifest.ts`, `files.ts` and `ingest.ts`. They take time and config as arguments, with no `Date.now()` or `process.env` inside.
- Only `repository.ts` knows tables and returns module types, not `$inferSelect` rows.
- Filesystem and GitHub are reached only through a port, an adapter and a container entry, each with a mock.
- Errors are app errors; their status mapping stays in `app.ts`.
- Queries are workspace-scoped through a join to `agents`.
- No repository interface unless a fake is needed (none planned).

## Steps
0. **Install dependencies** · REQ-08, REQ-33 · `cd server && pnpm add yaml@^2.6.1`; `cd client && pnpm add fflate@^0.8.3` · Track: main · depends on: none.

1. **Contract shapes** · REQ-62 (and the shapes for 07, 34, 37, 43, 45–57) · both `eval-ci.ts` copies (append the block from Contracts). · skills: `zod` · tests: extend `server/test/contracts.test.ts` if it exists (parse a valid and an invalid `CiInstallInput`, `CiRunsQuery` coercion, triggers `[]` rejected) · depends on: none · track: contract.

2. **Port interfaces** · REQ-12, REQ-45 · append `WorkflowRunMeta`, `ArtifactFileResult`, `GitHubActionsClient` and `RunnerBundleSource` to BOTH `adapters.ts` copies, identical · skills: `zod`, `typescript-expert` · tests: none (types) · depends on: none · track: contract.

3. **Schema and migration** · REQ-34, REQ-46, REQ-47, REQ-48, REQ-52, REQ-70 · edit `server/src/db/schema/ci.ts` as in Contracts, then `cd server && pnpm db:generate`. If pnpm's pre-run check fails, use the server INSIGHTS workaround `./node_modules/.bin/drizzle-kit generate`. Read the SQL for `--` lines. · skills: `drizzle-orm-patterns`, `postgresql-table-design` · tests: covered by step 8 `.it` · depends on: none · track: server.

4. **Runner-bundle adapter and config** · REQ-12, REQ-75:
   - `platform/config.ts`: add `runnerBundlePath`. Env `DEVDIGEST_RUNNER_BUNDLE` (absolute, or relative to cwd); default `fileURLToPath(new URL('../../../agent-runner/dist/index.js', import.meta.url))`. This is not a secret.
   - `adapters/runner-bundle/fs.ts`: `FsRunnerBundleSource(path)` implements `RunnerBundleSource`. It returns `null` on ENOENT and rethrows other errors.
   - `platform/container.ts`: getter `runnerBundle` and `ContainerOverrides.runnerBundle?`.
   - `adapters/mocks.ts`: `MockRunnerBundleSource(content: string | null)`.
   - skills: `onion-architecture` · tests: `adapters/runner-bundle/fs.test.ts` (temp dir, removed in `afterEach`) · depends on: 2 · track: server.

5. **GitHub Actions adapter and write-error mapping** · REQ-30, REQ-31, REQ-32, REQ-45, REQ-48, REQ-72:
   - `OctokitGitHubClient` also implements `GitHubActionsClient`. `listWorkflowRuns` uses `actions.listWorkflowRuns({ workflow_id: workflowFile, event: 'pull_request', per_page })` and maps `pull_requests[0]?.number ?? null`. `readRunArtifactFile` uses `actions.listWorkflowRunArtifacts`, picks by name, returns `too_large` if `size_in_bytes > maxBytes` before download, then `downloadArtifact({ archive_format: 'zip' })` → `extractSingleFile`.
   - New pure `adapters/github/artifact-zip.ts` · `extractSingleFile(zip: Uint8Array, fileName, maxBytes): ArtifactFileResult`. fflate two-pass: list with a filter that returns false and check `originalSize`, then decompress only that entry; UTF-8 decode with `fatal: true` → `not_text`.
   - `adapters/github/errors.ts` · `toWriteError(err)` → `GitHubWriteError(kind: 'no_access' | 'workflow_scope' | 'transient' | 'permanent')`, a new class in `platform/errors.ts`. Rules: `workflow_scope` when the message matches /workflow/i together with /scope|permission|refusing/i; `no_access` on 401/403/404.
   - `commitFiles`: catch only a 404 from the branch `getRef` (fall back to base); map other errors with `toWriteError`. `commitFiles` and `openPullRequest` throw mapped errors.
   - Container: `githubActions()` returns `overrides.githubActions` ?? the same cached Octokit instance as `github()` (shared `ConfigError` when there is no token). `ContainerOverrides.githubActions?`.
   - `MockGitHubClient` implements `GitHubActionsClient` with options `workflowRuns?: Record<string /*owner/name*/, WorkflowRunMeta[]>`, `artifacts?: Record<number, ArtifactFileResult>`, `failOn?: Partial<Record<'commitFiles'|'openPullRequest'|'listWorkflowRuns', Error>>`.
   - skills: `onion-architecture` · tests: `artifact-zip.test.ts` (ok / missing / too_large / not_text, zips built with fflate `zipSync` in the test); `errors.test.ts` for `toWriteError` · depends on: 2 · track: server.

6. **Pure generators and ingest mappers** · REQ-07–11, REQ-17–24, REQ-47–52, REQ-63, REQ-70, REQ-71:
   - `modules/ci/constants.ts`: values below.
   - `modules/ci/workflow.ts` · `renderWorkflow({ triggers: CiTrigger[], postAs: CiPostAs }): string`, with text exactly as the template below. Triggers are rendered in the fixed order opened, synchronize, reopened.
   - `modules/ci/manifest.ts`:
     - `slugify(name): string` (lowercase, `[^a-z0-9]+`→`-`, trim `-`, fallback `agent`);
     - `buildManifest(agent, skillSlugs): AgentManifestInput` (name, provider, model, system_prompt, skills, strategy, ci_fail_on);
     - `renderManifestYaml(m): string` (`yaml` `stringify`, block scalars for multi-line text).
   - `modules/ci/files.ts`:
     - `uniqueSkillSlugs(skills): {slug, body}[]` (dedupe with `-2`, `-3`);
     - `renderMemoryJsonl(entries: {scope, kind, content, repo: string|null}[]): string` (`JSON.stringify` per line, `''` when empty);
     - `buildCiFiles({ manifestSlug, manifestYaml, skills, memoryJsonl, runnerBundle, workflow }): CiFile[]` in REQ-07 order, `editable` true only for the workflow;
     - `replaceWorkflow(files, contents)`, `withoutWorkflow(files)`.
   - `modules/ci/ingest.ts`:
     - `shouldSkipRun(run)` (conclusion `skipped` | `cancelled`);
     - `parseArtifact(result: ArtifactFileResult, expectedAgent): { ok: true; artifact } | { ok: false; reason }` (JSON.parse → `CiResultArtifact.safeParse` → agent match);
     - `mapRunStatus(run, parsed): CiRunStatus` (REQ-50; `timed_out`, `startup_failure` and `failure` → failed; completed+success with valid artifact: findings 0 → `no_findings`, else `succeeded`; success with invalid artifact → failed);
     - `blockersFromCounts(counts, failOn)`: never → 0, critical → c, warning → c+w, any → c+w+s. Mirror reviewer-core `countBlockers` semantics; read it and keep it identical.
     - `toAgentRunStatus(status)`: failed → `failed`, else `done`.
   - skills: `onion-architecture`, `zod`, `unit-testing` · tests:
     - `workflow.test.ts`: REQ-17–24. Checks: no `pull_request_target`; `types:` matches the input; `permissions` block is exactly two lines; every `uses:` matches `/@[0-9a-f]{40} # v\d/`; the `run:` line has no `${{`; the env contains the `secrets.OPENROUTER_API_KEY` reference; the `if:` is the fork guard; the upload step has `if: always()`, `if-no-files-found: ignore` and `name: devdigest-result`; node `'22'`; `persist-credentials: false`.
     - `manifest.test.ts`: `yaml.parse` then `AgentManifest.safeParse` ok; empty skills; `ci_fail_on` carried.
     - `files.test.ts`: 6 file kinds, editable flags, empty memory, slug dedupe; no output matches `/sk-or-|ghp_|github_pat_/`.
     - `ingest.test.ts`: every status branch, oversize, malformed, wrong agent, blockers.
   - depends on: 1 · track: server.

7. **Repository, service, routes, registration** · REQ-06, REQ-10, REQ-12, REQ-25, REQ-27–32, REQ-34, REQ-43, REQ-45–57, REQ-62, REQ-63, REQ-67–72:
   - `repository.ts` (`CiRepository(db)`); every read is workspace-scoped through `innerJoin(agents)`:
     - `findInstallation(agentId, repo)`, `findOtherAgentInstallation(workspaceId, repo, agentId)`;
     - `upsertInstallation({agentId, repo, manifestSlug, manifestName})` (on conflict agent+repo update the manifest fields; `installed_at` keeps the first value);
     - `listInstallationsForAgent(workspaceId, agentId)` with the latest run (lateral or `distinct on`), `listInstallationsForWorkspace(workspaceId)` with the agent's `ci_fail_on`, model and id;
     - `memoryForExport(workspaceId, repoId)` (scope `global` OR (`repo` AND repo_id));
     - `findRunByGithubId(installationId, githubRunId)`, `upsertRunningRun(...)`;
     - `recordCompletedRun(...)`: ONE `db.transaction`. Upsert `ci_runs` by (installation, github_run_id). Insert the `agent_runs` row (`source='ci'`, `workspaceId`, `agentId`, `prId` from `pull_requests` where `repo_id` = connected repo id and `number` = PR number, else null; `ranAt`, provider `openrouter`, `model`, `durationMs`, `costUsd`, `status`, `error`, `findingsCount`, `blockers`). Set `ci_runs.agent_run_id`. This is the only write to `agent_runs` outside reviews. It is documented in the file header (owner of the CI ingest record) and `modules/reviews` is not touched.
     - `listRuns(workspaceId, query, pageSize)` → `{ items: CiRunRow[], total }`: `ran_at desc nulls last, id desc`; rows with a null installation are excluded.
   - `service.ts` (`CiService`):
     - Guards, shared by preview, install and update: agent exists (404); `enabled` (409 `agent_disabled`); provider `openrouter` (409 `unsupported_provider`); repo connected via `reposRepo.findByFullName` (404 `repo_not_found`); no other agent installed (409 `repo_has_other_agent`).
     - `buildFiles(workspaceId, agent, repoRow, opts)`: read the bundle FIRST (`null` → 503 `runner_bundle_missing`, message: "Runner bundle not found at <location>. Build it: cd agent-runner && pnpm install && pnpm build (or set DEVDIGEST_RUNNER_BUNDLE)"). Skills = `agentsRepo.linkedSkills` filtered on `skill.enabled`. `manifestSlug` = stored slug of the existing installation, else `slugify(agent.name)`.
     - `preview` → `{ files }`.
     - `install`:
       - Build the files; replace the workflow when `body.workflow` is given.
       - `open_pr`: `github()` (`ConfigError` → `github_token_missing`); `commitFiles({ branch: CI_BRANCH, base: repoRow.defaultBranch, message: 'Add DevDigest CI review', files })`; `findOpenPr` ?? `openPullRequest` (on 422 /already exists/i → `findOpenPr`); map `GitHubWriteError`.
       - Only after success: `upsertInstallation`.
       - `files`: `upsertInstallation`, `pr_url: null`.
       - Response files are the exact installed set.
     - `overview`.
     - `update`: 0 installations → 409 `no_installations`. Sequentially per installation: files `withoutWorkflow`, commit, find/open the PR, refresh `manifest_name`. Catch per repo → `{ error }` (sanitized message).
     - `refresh(workspaceId, now)`: `githubActions()` (`ConfigError` → 400). Then per installation, sequentially, inside a try/catch per repo:
       - `listWorkflowRuns(WORKFLOW_FILE, { perPage: 100 })`; skip per `shouldSkipRun`.
       - Existing row that is not `running` → skip.
       - Stop after `MAX_NEW_RUNS_PER_REPO` new rows.
       - Not completed → `upsertRunningRun`.
       - Completed → `readRunArtifactFile(..., { maxBytes: ARTIFACT_MAX_BYTES })` → `parseArtifact(…, installation.manifestName)` → `mapRunStatus` → `recordCompletedRun`. Cost, duration, counts and PR come from the artifact only when it is valid; the PR number comes from the run metadata, else the artifact.
       - Count `ingested` and `updated`.
     - `listRuns`.
     - Logs carry repo and counts only, never tokens or bodies.
   - `routes.ts`: the 6 endpoints from Contracts, with rate limits via `config: { rateLimit: { max, timeWindow: '1 minute' } }`.
   - `modules/index.ts`: `ci` entry.
   - skills: `onion-architecture`, `fastify-best-practices`, `drizzle-orm-patterns`, `zod` · tests: step 8 · depends on: 1, 2, 3, 4, 5, 6 · track: server.

8. **Server integration tests** · REQ-06, 10, 12, 25, 27–34, 43, 45–57, 62, 63, 67–72, 75:
   - Shared setup: `server/test/ci-export.it.test.ts` and `server/test/ci-ingest.it.test.ts` import `test/helpers/pg.ts`, use `buildApp({ overrides: { github, githubActions (same MockGitHubClient), runnerBundle, secrets: { get: async () => undefined } } })` (or a mock secret where a token is needed) and a fixed clock where times are asserted.
   - `ci-export.it`:
     - 404 / 422 / 409 (disabled, non-openrouter, other agent);
     - 503 when the bundle is missing, with no rows;
     - PR flow: branch `devdigest/ci`, base = repo default, the PR is reused on the second install, and `committed` holds all paths;
     - edited workflow committed verbatim;
     - `failOn.commitFiles` gives no installation, then a retry gives 1 PR;
     - zip action;
     - two installs → 1 row;
     - update: no workflow path, same yaml path after an agent rename, per-repo error;
     - responses contain no token string.
   - `ci-ingest.it`:
     - running → no agent_runs, then completed → the same ci_run is updated and an agent_run is created (`source='ci'`, PR linked when imported, else null; blockers);
     - skipped and cancelled not stored;
     - double refresh → no duplicates;
     - invalid, oversize and wrong-agent artifacts → failed with a reason and null cost/duration;
     - one repo throws → the others are ingested and the error is reported;
     - list: order, 50 per page, filters.
   - `ci-ratelimit.it.test.ts`: `NODE_ENV=development`, 6th export within a minute → 429.
   - skills: `unit-testing` (applies in spirit; `.it` rules from `TESTING.md`) · depends on: 7 · track: server.

9. **Client data hooks and nav** · REQ-01, REQ-45, REQ-76:
   - `client/src/lib/hooks/ci.ts`: `useCiOverview(agentId)` (key `["ci", agentId]`), `useCiPreview()` (mutation), `useCiInstall()` (invalidate `["ci", agentId]`, `["ci-runs"]`), `useCiUpdate()` (invalidate `["ci", agentId]`), `useCiRuns(query)` (key `["ci-runs", query]`), `useCiRefresh()` (invalidate `["ci-runs"]` and `["ci"]`). Types come from `@devdigest/shared`. No query-level retry on HTTP errors.
   - `vendor/ui/nav.ts`: append a group `{ section: "GLOBAL", items: [{ key: "ci-runs", label: "CI Runs", icon: <existing icon, verify in vendor/ui/icons.tsx>, href: "/ci-runs" }] }`.
   - skills: `frontend-ui-architecture` · tests: `hooks/ci.test.ts` (URLs, invalidation) · depends on: 1 · track: client.

10. **Export to CI wizard** · REQ-02–07, 11, 13–16, 25, 26, 30, 33, 35, 36, 67, 68, 74 · design: `specs/2026-12-14-agent-ci-export.design.md` screens 2–5:
    - Location: `client/src/app/agents/[id]/_components/ExportCiWizard/` (`ExportCiWizard.tsx`, `index.ts`, `constants.ts` with TARGETS, TRIGGERS, POST_AS and DOCS_URL, `helpers.ts`, `_components/{TargetStep,PreviewStep,ConfigureStep,InstallStep,InstallSuccess}`).
    - Structure: a modal on `Modal` with `ExportWizardSteps`.
    - State: one `useReducer`, holding step, repo, triggers, postAs, files, workflowDraft, workflowEdited, action and result.
    - Step flow:
      - Preview is fetched on entering Preview. A Configure change calls preview again; when `workflowEdited` is set, confirm first (REQ-16) and keep the draft on decline.
      - The read-only `.devdigest/runner/index.js` view shows a size line plus a truncated head (full contents are kept for install and zip).
      - The workflow is a textarea; the "no longer checked" notice shows when edited.
      - Install posts `workflow` only when edited.
      - The zip comes from `helpers.ts` · `buildZip(files): Uint8Array` (fflate `zipSync`, paths as given) plus a download through Blob/object URL in the handler.
      - The submit button is disabled while pending.
      - Server errors are shown by code (`github_*`, `repo_has_other_agent`, `runner_bundle_missing`), with the zip option still enabled.
    - Strings live in the `ci` namespace and contain no `{` except ICU placeholders. The YAML is never in messages.
    - skills: `frontend-ui-architecture`, `react-best-practices`, `react-testing-library`, `next-best-practices` · tests:
      - `ExportCiWizard.test.tsx`: full flow; disabled Continue with no repo or no triggers; empty repos; coming-soon cards; confirm overwrite accept and decline; edited notice; double submit blocked; error message; success checklist.
      - `helpers.test.ts`: reducer and `canContinue`; `buildZip` round-trip with `unzipSync`.
    - depends on: 9 · track: client.

11. **Agent page: button and CI tab** · REQ-01, 06, 37–44, 68, 76 · design screen 1:
    - `page.tsx`: `VALID_TABS` += `ci`; an "Add to CI" button next to "Run on a PR…", disabled with a tooltip (title plus `aria-describedby`) when `!agent.enabled` or `agent.provider !== 'openrouter'`; the page owns the wizard open state.
    - `AgentEditor/constants.ts`: TABS += `{ key: "ci", labelKey: "editor.tabs.ci", icon: … }` after evals.
    - `AgentEditor.tsx`: renders `CiTab` and passes `onAddToCi`.
    - New `AgentEditor/_components/CiTab/` with `_components/{FailCiOnControl,InstallationRow,UpdateResults}` and `helpers.ts`:
      - `relativeTime(iso, now)`;
      - `failOnSegment(value)`, where `any` → null.
    - Fail CI on persists through `useUpdateAgent` `{ ci_fail_on }`.
    - Notice when installations > 0.
    - "Update CI config" is disabled with 0 installations and shows per-repo results.
    - `messages/en/agents.json` gets `editor.tabs.ci`.
    - skills: same as 10 · tests: `CiTab.test.tsx` (badge N, rows, "No runs yet", empty state, `any` → none selected, PUT body, notice, update disabled and results); `AgentEditor.test.tsx` extended for the tab; page button disabled cases · depends on: 9, 10 · track: client.

12. **CI Runs page** · REQ-45, 56–61 · design: sidebar item (screen 1):
    - `client/src/app/ci-runs/page.tsx` (thin, `AppShell`) plus `_components/CiRunsView/` with `_components/{RunsFilters,RunsTable}` and `helpers.ts` (`formatCost`, `formatDuration`, "—" for null).
    - On mount, call refresh once, then list.
    - Filters: repo, agent and status (repo and agent options from `useCiRuns` data plus `useAgents`), with pagination of 50.
    - "View job ↗" uses `target="_blank" rel="noopener noreferrer"` and only GitHub `html_url`s.
    - Empty state links to `/agents`; error state uses `ErrorState` with retry; Refresh is disabled with a spinner while pending; refresh `errors[]` are shown per repo.
    - skills: same as 10 · tests: `CiRunsView.test.tsx`, `helpers.test.ts` · depends on: 9 · track: client.

13. **Repo-level wrap-up (main session, after the tracks)** · REQ-73, REQ-74 (docs part):
    - `scripts/dev.sh`: if `agent-runner/dist/index.js` is missing, run `(cd agent-runner && pnpm install --frozen-lockfile=false && pnpm build) || echo "warn: runner bundle not built"`.
    - `README.md`: one paragraph on building the runner bundle and `DEVDIGEST_RUNNER_BUNDLE`.
    - Verify the three action SHAs with `git ls-remote https://github.com/actions/<name> refs/tags/<tag>`.
    - Append `INSIGHTS.md` entries.
    - Track: none.

Constants (`modules/ci/constants.ts`):
- `CI_BRANCH='devdigest/ci'`
- `WORKFLOW_FILE='devdigest-review.yml'`
- `WORKFLOW_PATH='.github/workflows/devdigest-review.yml'`
- `RUNNER_PATH='.devdigest/runner/index.js'`
- `MEMORY_PATH='.devdigest/memory.jsonl'`
- `PR_TITLE='Add DevDigest CI review'`
- `ARTIFACT_NAME='devdigest-result'`
- `ARTIFACT_FILE='devdigest-result.json'`
- `ARTIFACT_MAX_BYTES=65536`
- `MAX_NEW_RUNS_PER_REPO=100`
- `RUNS_PAGE_SIZE=50`
- `PINNED_ACTIONS`:
  - checkout `11bd71901bbe5b1630ceea73d27597364c9af683` # v4.2.2
  - setup-node `49933ea5288caeca8642d1e84afbd3f7d6820020` # v4.4.0
  - upload-artifact `ea165f8d65b6e75b540449e92b4886f43607fa02` # v4.6.2
  
  Step 13 verifies these SHAs.

Workflow template (rendered by `renderWorkflow`; `<types>` = selected triggers, `<post_as>` = the literal enum value):
```
name: DevDigest Review
on:
  pull_request:
    types: [<types>]
permissions:
  contents: read
  pull-requests: write
jobs:
  review:
    if: github.event.pull_request.head.repo.full_name == github.repository
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@<sha> # v4.2.2
        with:
          persist-credentials: false
      - uses: actions/setup-node@<sha> # v4.4.0
        with:
          node-version: '22'
      - name: Run DevDigest review
        run: node .devdigest/runner/index.js
        env:
          OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}
          GITHUB_TOKEN: ${{ github.token }}
          PR_NUMBER: ${{ github.event.pull_request.number }}
          DEVDIGEST_POST_AS: <post_as>
      - name: Upload result
        if: always()
        uses: actions/upload-artifact@<sha> # v4.6.2
        with:
          name: devdigest-result
          path: devdigest-result.json
          if-no-files-found: ignore
```

## Parallel tracks
| Track | Steps | Boundaries (globs it may change) | Wave |
|---|---|---|---|
| main | 0 | `server/package.json`, `server/pnpm-lock.yaml`, `client/package.json`, `client/pnpm-lock.yaml` | before wave 0 |
| contract | 1, 2 | `server/src/vendor/shared/contracts/eval-ci.ts`, `client/src/vendor/shared/contracts/eval-ci.ts`, `server/src/vendor/shared/adapters.ts`, `client/src/vendor/shared/adapters.ts`, `server/test/contracts.test.ts` | 0 |
| server | 3–8 | `server/src/db/schema/ci.ts`, `server/src/db/migrations/**` (generated by `pnpm db:generate` only), `server/src/modules/ci/**`, `server/src/modules/index.ts`, `server/src/adapters/github/**`, `server/src/adapters/runner-bundle/**`, `server/src/adapters/mocks.ts`, `server/src/platform/{container,config,errors}.ts`, `server/test/ci-*.it.test.ts`, `server/.env.example` | 1 |
| client | 9–12 | `client/src/lib/hooks/ci.ts`, `client/src/lib/hooks/ci.test.ts`, `client/src/lib/hooks/index.ts`, `client/src/app/agents/[id]/**`, `client/src/app/ci-runs/**`, `client/src/vendor/ui/nav.ts`, `client/messages/en/ci.json`, `client/messages/en/agents.json` | 1 |

Server and client meet only through the contract (Contracts section). No `mcp` or `core` track. Step 13 is done by the main session.

## Agent handoffs
Run `/sdd-run plan=specs/2026-12-14-agent-ci-export.plan.md` in a new chat.

## Verification
- `sh .claude/scripts/checks.sh --changed` (typecheck, tests including `.it`, contracts-sync, boundaries). Server INSIGHTS workarounds apply: Rancher `DOCKER_HOST`, the nvm PATH, and `HOME=<empty>` for `.it`.
- `cd server && pnpm db:migrate` after reading the generated SQL.
- `cd agent-runner && pnpm build`, then call `POST /agents/:id/export-ci/preview` against the dev server: 6 file kinds, bundle present (REQ-12 happy path).
- `cd client && pnpm dev`: open `/agents/<id>?tab=ci` and `/ci-runs`. This checks the runtime `@devdigest/shared` import (client INSIGHTS 2026-12-03) and the wizard against the design.
- Manual REQ-64–66 on a test repository: merge the install PR, set `OPENROUTER_API_KEY`, add the required check `review`, open a PR with a planted CRITICAL, check that the job is red, then Refresh CI Runs.

## Risks & constraints
- `contracts-sync`: append only; any edit to `eval-ci.ts` line 3 or to the existing `GitHubClient` body fails the check (server INSIGHTS 2026-12-09).
- The bundle is ESM (`import.meta.url` in `agent-runner/src/index.ts`) but is named `.js` with no `package.json` in the target repo. Node 22's module syntax detection runs it (with a warning). Confirm in the REQ-64 manual run; a fix would need an agent-runner change (NON-02), so record it as an Open question if it fails.
- The action SHAs come from memory and must be verified (step 13) before merge.
- The `ci` repository writes `agent_runs`, a table owned by reviews (REQ-52/69). It is one documented write in a transaction; architecture-reviewer may flag it, and that is accepted per spec.
- Bundle size (about MBs) travels in the preview and export JSON responses. The response limit is not bounded by Fastify `bodyLimit`, but the client must not render the whole file in the DOM (step 10 truncates the view).
- `ConfigTab` also saves `ci_fail_on` from its own form state. Tabs unmount on switch, so it re-reads the agent; keep it that way.
- Security-sensitive paths (workflow generation, token use, untrusted artifact ingest, `target="_blank"` links), so security-reviewer applies.
- `implementer-guard` blocks `pnpm add`, so step 0 runs in the main session. Migrations come only from `db:generate`.
- `agent-runner/.gitignore` ignores `dist/` despite the root un-ignore. The bundle is a local build artifact; nothing in this plan commits it.

## Open questions
None blocking. The bundle ESM-detection check (Risks) is confirmed during the manual REQ-64 run.
