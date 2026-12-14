# Spec: Export review agent to CI (GitHub Actions)
Spec ID: SPEC-2026-12-14-agent-ci-export
Status: draft
Supersedes: None
Modules: server, client (consumes agent-runner unchanged)

## Problem and user
An engineer has tuned a review agent in DevDigest and wants that agent to review every pull request of a GitHub repository automatically, with the same engine used locally (`reviewer-core` via the bundled `agent-runner`), and to block merges when a CRITICAL finding lands. Today the agent works only inside the local studio. The engineer also wants to see where the agent is installed and how its CI runs went, without leaving DevDigest.

The first version is deliberately simple; it will be iterated once real usage is known.

Design: [2026-12-14-agent-ci-export.design.md](2026-12-14-agent-ci-export.design.md) (transcription of five pasted screenshots).

Reality of the codebase this spec rests on:
- `server/src/modules/ci/` does not exist yet; this spec creates a new minimal `ci` module. `agent-runner` already expects it (`agent-runner/src/index.ts` references `server/src/modules/ci/constants.ts` / `workflow.ts`).
- Existing and reused: tables `ci_installations` and `ci_runs` (`server/src/db/schema/ci.ts`); `agent_runs.source` enum `local|ci`; `agents.ci_fail_on` (`never|critical|warning|any`, default `critical`); contract `contracts/eval-ci.ts` (`CiTarget`, `CiFile`, `AgentManifest`, `CiExportInput`, `CiInstallation`, `CiExport`, `CiRun`, `CiRunStatus`, `CiResultArtifact`); GitHub adapter methods `commitFiles`, `openPullRequest`, `findOpenPr`; UI primitives `ExportWizardSteps`, `LiveLogStream`, `AutoTriggerStatus` in `client/src/vendor/ui/`.
- `agent-runner` (not changed) runs as `node .devdigest/runner/index.js`, reads `.devdigest/agents/<slug>.yaml` and `.devdigest/skills/*.md`, reads `OPENROUTER_API_KEY`, `GITHUB_TOKEN`, `GITHUB_REPOSITORY`, `PR_NUMBER`, `DEVDIGEST_POST_AS` from env, writes `devdigest-result.json` (`CiResultArtifact`), and exits `1` when the deterministic gate (`ci_fail_on`) requests changes or on any hard failure (then no artifact is written). It does not read `memory.jsonl`.

## Goals / Non-goals
Goals:
- "Add to CI" button and a 4-step Export to CI wizard (Target → Preview → Configure → Install) built on `ExportWizardSteps`.
- Generate 6 files for GitHub Actions: agent manifest, one file per attached skill, `.devdigest/memory.jsonl`, `.devdigest/runner/index.js`, `.github/workflows/devdigest-review.yml` (workflow editable in Preview).
- Install by committing to branch `devdigest/ci` and opening (or reusing) a PR, or by downloading a zip; never write to the default branch.
- CI tab on the agent page: installations, last run status, "Fail CI on" (per agent), "Update CI config".
- Global CI Runs page listing ingested runs with a link to the GitHub Actions job.
- Ingest: on Refresh, the server pulls workflow runs and the `devdigest-result` artifact through the GitHub API with the user's token, validates it against `CiResultArtifact`, and records it in `agent_runs` (`source='ci'`) and `ci_runs`.
- Secure workflow by construction (minimal permissions, no `pull_request_target`, SHA-pinned actions, secrets only from GitHub Secrets, untrusted PR data only via `env`).

Non-goals:
- Generators for CircleCI, Jenkins and Generic CLI (cards visible but disabled, labelled "Coming soon").
- Any change to `agent-runner` or `reviewer-core`.
- Push/webhook ingest, tunnels, GitHub App.
- Multi-run service, PR feed, MCP exposure.
- Per-installation "Fail CI on", reviewing fork PRs, uninstalling from a repo.

## User stories
- US-1: As an engineer, I deploy an agent to a repository's GitHub Actions through a wizard so that every PR is reviewed automatically by the same engine as locally.
- US-2: As an engineer, I review and edit the generated workflow before the PR is created.
- US-3: As an engineer, I either open a PR with the files or download a zip.
- US-4: As an engineer, I see on the agent page in how many repositories the agent is active and the status of its last run.
- US-5: As an engineer, I see all CI runs on the CI Runs page, and a CRITICAL finding blocks the merge through a required check.

## Acceptance criteria (EARS)

Entry and wizard
- AC-01: The system (shall) show an "Add to CI" button and a "CI" tab (after Stats) on the agent page, and a "CI Runs" item under GLOBAL in the sidebar after "Agent Performance".
- AC-02: `КОЛИ` the user clicks "Add to CI" or the "+ Add repository" row, the system (shall) open the Export to CI modal at step Target with the stepper Target → Preview → Configure → Install and the subtitle "Run <agent name> automatically on pull requests".
- AC-03: The system (shall) show the Target cards GitHub Actions (selected, badge "recommended"), CircleCI, Jenkins and Generic CLI, where the last three are disabled and labelled "Coming soon".
- AC-04: The system (shall) require the user to choose a repository from the connected repositories in step Target before "Continue" is enabled.
- AC-05: `ЯКЩО` no repository is connected, `ТОДІ` the system (shall) show an empty state with a link to add a repository and keep "Continue" disabled.
- AC-06: `ЯКЩО` the agent is disabled, `ТОДІ` the system (shall) disable "Add to CI" with an explanatory tooltip and the export API (shall) respond 409.

Preview and Configure
- AC-07: `КОЛИ` the user enters step Preview, the system (shall) list exactly these files: `.devdigest/agents/<agent-slug>.yaml`, one `.devdigest/skills/<skill-slug>.md` per attached skill, `.devdigest/memory.jsonl`, `.devdigest/runner/index.js`, `.github/workflows/devdigest-review.yml`, and show the selected file's contents.
- AC-08: The system (shall) generate the manifest so that it validates against `AgentManifest` and carries the agent's name, provider, model, system prompt, skill slugs, strategy and current `ci_fail_on`.
- AC-09: `ЯКЩО` the agent has no skills, `ТОДІ` the system (shall) generate the manifest with an empty skills list and no skill files.
- AC-10: The system (shall) generate `.devdigest/memory.jsonl` as one JSON object per line from the workspace's memory entries with scope `global` and with scope `repo` for the chosen repository, and as an empty file when there are none.
- AC-11: The system (shall) mark only the workflow file as "editable"; all other files (shall) be read-only in Preview.
- AC-12: `ЯКЩО` the runner bundle is not available on the server, `ТОДІ` the system (shall) refuse the preview and the export with an error that names the missing bundle and how to build it, and (shall) not produce a partial file set.
- AC-13: The system (shall) offer in step Configure the triggers `pull_request:opened` (checked), `pull_request:synchronize` (checked) and `pull_request:reopened` (unchecked), and "Post results as" GitHub review (default, "recommended"), PR comment, None (exit code only), with the info box about blocking merges from the design.
- AC-14: `ЯКЩО` the user unchecks every trigger, `ТОДІ` the system (shall) keep "Continue" disabled and show that at least one trigger is required.
- AC-15: `КОЛИ` the Configure values change, the system (shall) regenerate the workflow from them.
- AC-16: `ЯКЩО` the workflow was edited by hand and the Configure values change, `ТОДІ` the system (shall) ask for confirmation before overwriting the edits, and (shall) keep the edited workflow when the user declines.

Generated workflow security
- AC-17: The system (shall) generate a workflow triggered only by `pull_request` with the selected activity types and never by `pull_request_target`.
- AC-18: The system (shall) generate the workflow with `permissions` limited to `contents: read` and `pull-requests: write`.
- AC-19: The system (shall) reference every external action by a full 40-character commit SHA (with the version in a trailing comment) and never by a tag or branch.
- AC-20: The system (shall) pass `OPENROUTER_API_KEY` to the runner only as `${{ secrets.OPENROUTER_API_KEY }}` in the step `env`, and (shall) never write the key or any other secret into a generated file other than that reference.
- AC-21: The system (shall) pass PR-derived values (PR number, post mode) to the runner only through step `env`, and the generated `run:` scripts (shall) contain no `${{ github.event.* }}` or `${{ github.head_ref }}` expressions.
- AC-22: The system (shall) generate the job condition so that it is skipped for pull requests whose head repository differs from the base repository (fork PRs).
- AC-23: The system (shall) generate a step that uploads only `devdigest-result.json` as the artifact `devdigest-result`, runs even when the review step fails, and does not fail when the file is absent.
- AC-24: The system (shall) generate a workflow that sets up Node 22, checks out without persisting credentials, and runs `node .devdigest/runner/index.js`.
- AC-25: `ЯКЩО` the user edits the workflow by hand, `ТОДІ` the system (shall) still install the edited contents as given, without re-validating them against AC-17…AC-24, and (shall) show a notice that the edited workflow is no longer checked by DevDigest.

Install
- AC-26: The system (shall) offer in step Install "Open a PR with these files" (default, "recommended") with the text naming the repository, the PR title "Add DevDigest CI review" and the number of files, and "Copy files as a zip — add them manually", plus the link "Need help? See the GitHub Action setup docs →".
- AC-27: `КОЛИ` the user installs with "Open a PR", the system (shall) commit the files to branch `devdigest/ci` based on the repository's default branch and open a PR titled "Add DevDigest CI review" into the default branch, and (shall) never commit to the default branch.
- AC-28: `ЯКЩО` an open PR from `devdigest/ci` already exists, `ТОДІ` the system (shall) add a new commit to that branch and return the existing PR URL instead of opening a second PR.
- AC-29: `ЯКЩО` `.github/workflows/devdigest-review.yml` or other generated paths already exist in the repository, `ТОДІ` the system (shall) overwrite them on branch `devdigest/ci` so the change is visible in the PR diff.
- AC-30: `ЯКЩО` no GitHub token is configured or the token lacks write access to the repository, `ТОДІ` the system (shall) fail the PR install with an error that states the missing access, while the zip option (shall) stay available.
- AC-31: `ЯКЩО` GitHub rejects the commit because the token cannot write workflow files, `ТОДІ` the system (shall) fail with an error naming the required permission (classic token scope `workflow`, fine-grained "Workflows: write").
- AC-32: `ЯКЩО` any GitHub call fails during install, `ТОДІ` the system (shall) show the error, record no installation, and allow retry without creating duplicate PRs.
- AC-33: `КОЛИ` the user installs with the zip option, the system (shall) download a zip that contains exactly the previewed files at their repository-relative paths, including the edited workflow.
- AC-34: `КОЛИ` an install (PR or zip) succeeds, the system (shall) record or update exactly one installation for the pair (agent, repository) with target GitHub Actions.
- AC-35: `КОЛИ` an install succeeds, the system (shall) show a success view with the PR link (PR option) and a checklist: add the repository secret `OPENROUTER_API_KEY`, add the required status check `DevDigest Review / review` in branch protection, and a warning that fork PRs are skipped and a skipped required check counts as passing on GitHub.
- AC-36: While the install request is in progress, the system (shall) show its progress and prevent a second submission.

CI tab and Fail CI on
- AC-37: The system (shall) show on the CI tab the header "CI deployment", a badge "Active in N repos" where N is the number of installations, and one row per installation with the repository, target "GitHub Actions", the status of the latest ingested run and its relative time, plus a dashed "+ Add repository" row.
- AC-38: `ЯКЩО` an installation has no ingested run, `ТОДІ` the system (shall) show "No runs yet" in that row instead of a status.
- AC-39: `ЯКЩО` the agent has no installations, `ТОДІ` the system (shall) show an empty state explaining CI deployment with an "Add to CI" action, and hide the "Active in N repos" badge.
- AC-40: The system (shall) show a "Fail CI on" control with Critical, Warning + and Never, mapped to the agent's `ci_fail_on` values `critical`, `warning` and `never`, and (shall) persist the selection on the agent.
- AC-41: `ЯКЩО` the agent's stored `ci_fail_on` is `any`, `ТОДІ` the system (shall) show none of the segments as selected until the user picks one.
- AC-42: `КОЛИ` "Fail CI on" changes and the agent has installations, the system (shall) show a notice that the change applies to installed repositories only after "Update CI config".
- AC-43: `КОЛИ` the user clicks "Update CI config", the system (shall), for each installation, commit the regenerated manifest, skill files, memory file and runner bundle to `devdigest/ci` and open or reuse the PR, leaving the installed workflow file untouched, and (shall) report the PR URL or error per repository.
- AC-44: `ЯКЩО` the agent has no installations, `ТОДІ` the system (shall) disable "Update CI config".

Ingest
- AC-45: `КОЛИ` the user opens the CI Runs page or clicks "Refresh" there, the system (shall) fetch, through the GitHub API with the user's configured token, the runs of `devdigest-review.yml` for every installation's repository and ingest every run not yet stored.
- AC-46: The system (shall) store each GitHub workflow run at most once, so repeated refreshes create no duplicates.
- AC-47: `КОЛИ` a completed run has a `devdigest-result` artifact, the system (shall) validate `devdigest-result.json` against `CiResultArtifact` and record the run with findings count, cost, duration, PR number, job URL and severity counts.
- AC-48: `ЯКЩО` the artifact is missing, larger than 64 KB, not valid JSON, or fails `CiResultArtifact` validation, `ТОДІ` the system (shall) record the run as `failed` with a reason and no findings, cost or duration taken from the artifact.
- AC-49: `ЯКЩО` the artifact's `agent` does not match the installation's agent manifest name, `ТОДІ` the system (shall) treat the artifact as invalid per AC-48.
- AC-50: The system (shall) map a run's status as: `running` while the GitHub run is not completed; `no_findings` when completed with a valid artifact and zero findings; `succeeded` when completed successfully with findings; `failed` when the job concluded with failure (gate triggered or hard failure) or per AC-48.
- AC-51: `ЯКЩО` a GitHub run was skipped (fork PR) or cancelled, `ТОДІ` the system (shall) not record it.
- AC-52: `КОЛИ` a run is recorded, the system (shall) also record an agent run with `source='ci'`, the installation's agent, the matching imported PR when one exists (otherwise none), and the cost, duration, findings count and status; the number of blockers (shall) be computed from the artifact's severity counts and the agent's current `ci_fail_on`.
- AC-53: `ЯКЩО` a run with status `running` completes later, `ТОДІ` the system (shall) update the stored run on the next refresh instead of adding a new one.
- AC-54: `ЯКЩО` the GitHub API fails for one repository during refresh, `ТОДІ` the system (shall) still ingest the other repositories and report the failed repository with its error.
- AC-55: The system (shall) never ingest CI results from any source other than the GitHub API calls of AC-45.

CI Runs page
- AC-56: The system (shall) list CI runs newest first with columns repository, PR number, agent, status, findings, cost, duration and a "View job ↗" link to the GitHub Actions run, opened in a new tab.
- AC-57: The system (shall) page the list at 50 runs per page and offer filters by repository, agent and status.
- AC-58: `ЯКЩО` there are no runs, `ТОДІ` the system (shall) show an empty state with a link to the agents page to add an agent to CI.
- AC-59: `ЯКЩО` cost or duration is unknown, `ТОДІ` the system (shall) show "—" instead of a number.
- AC-60: While a refresh is in progress, the system (shall) show a loading indicator and disable "Refresh".
- AC-61: `ЯКЩО` the runs cannot be loaded, `ТОДІ` the system (shall) show an error state with a retry action.

Contracts and secrets
- AC-62: The system (shall) validate every new request body and query with zod contracts and respond 422 to invalid input before the handler; an unknown agent or installation (shall) produce 404.
- AC-63: The system (shall) never include the GitHub token, `OPENROUTER_API_KEY` or any other secret in generated files, the zip, API responses, server logs or stored run rows.

End-to-end outcome (manual acceptance with a test repository)
- AC-64: `КОЛИ` a test PR is opened in a repository where the installation PR was merged and the secret is set, the system (shall) produce the agent's review on that PR via the runner.
- AC-65: `ЯКЩО` that PR has a grounded CRITICAL finding and "Fail CI on" is Critical, `ТОДІ` the `DevDigest Review / review` check (shall) be red.
- AC-66: `КОЛИ` that run is completed and the user refreshes CI Runs, the system (shall) show it with a working link to the GitHub Actions run.

## Edge cases
| # | Edge case | AC |
|---|---|---|
| E1 | No connected repository | AC-05 |
| E2 | Agent disabled | AC-06 |
| E3 | Agent without skills | AC-09 |
| E4 | No memory entries | AC-10 |
| E5 | Runner bundle missing on the server | AC-12 |
| E6 | All triggers unchecked | AC-14 |
| E7 | Workflow hand-edited, then Configure changed | AC-16 |
| E8 | Hand-edited workflow weakens security | AC-25 |
| E9 | Branch `devdigest/ci` / open PR already exists | AC-28 |
| E10 | Workflow file already exists in repo | AC-29 |
| E11 | No token / no write access | AC-30 |
| E12 | Token cannot write workflows | AC-31 |
| E13 | GitHub failure mid-install, retry | AC-32 |
| E14 | Same agent installed twice into the same repo | AC-34 |
| E15 | Fork PR (no secrets) | AC-22, AC-35, AC-51 |
| E16 | Installation without runs | AC-38 |
| E17 | Agent without installations | AC-39, AC-44 |
| E18 | Stored `ci_fail_on = any` | AC-41 |
| E19 | Fail CI on changed after install | AC-42, AC-43 |
| E20 | Hand-edited workflow during Update CI config | AC-43 |
| E21 | Artifact missing (runner hard failure), oversized, malformed, wrong schema | AC-48 |
| E22 | Artifact claims another agent | AC-49 |
| E23 | Repeated refresh / run still in progress | AC-46, AC-53 |
| E24 | Skipped or cancelled GitHub run | AC-51 |
| E25 | PR not imported in DevDigest | AC-52 |
| E26 | GitHub API failure for one repo during refresh | AC-54 |
| E27 | CI Runs empty, unknown cost/duration, load error | AC-58, AC-59, AC-61 |
| E28 | Fail CI on = Never: gate never fails, but a hard runner failure still exits 1 (red check) | AC-50, AC-65 |
| E29 | Double submit of Install | AC-36 |
| E30 | Invalid input / unknown ids | AC-62 |

## Module interactions
- client → server (new `ci` module routes, all zod-validated):
  - `POST /agents/:id/export-ci/preview` — body: repo, triggers, post_as → generated `CiFile[]`; no side effects.
  - `POST /agents/:id/export-ci` — body: `CiExportInput` plus the optional edited workflow contents → `CiExport` (installation, files, `pr_url`); `action: open_pr | files` (zip is built from the returned files for `files`).
  - `GET /agents/:id/ci` — installations with the latest run each.
  - `POST /agents/:id/ci/update` — per-installation result (PR URL or error).
  - `GET /ci/runs` — filters repo, agent, status; page size 50.
  - `POST /ci/runs/refresh` — ingest summary (ingested count, per-repo errors).
  - "Fail CI on" uses the existing agent update route (`ci_fail_on` field).
  - Export, update and refresh routes get a tighter rate limit than the global 120/min.
- client components: the wizard uses `ExportWizardSteps`; Install progress may reuse `LiveLogStream`; installation rows may reuse `AutoTriggerStatus` for the trigger summary. All data goes through hooks in `src/lib/hooks/*`; strings live in `messages/<locale>/*.json`.
- server `ci` service → agents/skills/memory data (read) → generators (manifest, skill files, memory.jsonl, workflow) → runner bundle read from the built `agent-runner/dist/index.js` → GitHub adapter (`commitFiles`, `findOpenPr`, `openPullRequest`). The GitHub token is resolved only via SecretsProvider.
- server `ci` ingest → GitHub adapter (new port methods: list workflow runs for a workflow file, download a run artifact) → `CiResultArtifact.safeParse` → `ci_runs` + `agent_runs (source='ci')`.
- Data ownership: the `ci` module owns `ci_installations` and `ci_runs`. Schema additions needed for idempotency and the CI tab (GitHub run id, link to the agent run, failure reason, uniqueness of agent+repo installation) go through `pnpm db:generate`, never hand-edited migrations.
- Contracts: `contracts/eval-ci.ts` in both `server/src/vendor/shared` and `client/src/vendor/shared`. The copies already differ (the client copy lacks `AgentManifest`), so new shapes are added as new lines rather than edits to drifted lines.
- Target repo GitHub Actions → `agent-runner` bundle (unchanged) → OpenRouter + GitHub API (post review/comment) → artifact `devdigest-result`. No path from CI back to the local server.
- MCP: not exposed.

## Non-functional requirements
- Simplicity first: one target (GitHub Actions), pull-based ingest, no background polling.
- Performance: preview under 1 s for an agent with up to 20 skills, excluding bundle read; refresh processes repositories sequentially with per-call GitHub timeouts and stops at 100 new runs per repository per refresh.
- Hermetic tests: GitHub, LLM and file system are mocked via `server/src/adapters/mocks.ts`; DB-backed tests are `*.it.test.ts`; no keys in tests.
- Security: AC-17…AC-24 and AC-63 are covered by generator tests that inspect the generated YAML text.
- Accessibility: wizard cards and segmented control are keyboard-operable; disabled cards expose "Coming soon" to assistive tech.

## Inputs and provenance
| Input | Source | Trust |
|---|---|---|
| Agent config (name, prompt, model, skills, `ci_fail_on`) | DevDigest DB, user-authored | trusted (user) |
| Skill bodies | DevDigest DB (may originate from imports) | semi-trusted; copied verbatim |
| Memory entries | DevDigest DB (may originate from LLM learnings) | semi-trusted; copied verbatim |
| Runner bundle | local build of `agent-runner/dist/index.js` | trusted build artifact |
| Repository choice, triggers, post mode, edited workflow | wizard (user) | user input; zod-validated |
| GitHub token | SecretsProvider | secret |
| Repository default branch, existing files/branches/PRs | GitHub API | untrusted |
| Workflow runs, job URLs, conclusions | GitHub API | untrusted |
| `devdigest-result.json` | artifact produced in the target repo's CI | untrusted |
| PR title, body, branch names, comments | GitHub (consumed by the runner in CI, not by the server) | untrusted |
| `OPENROUTER_API_KEY` | GitHub Secrets of the target repo | secret; never seen by DevDigest |

## Untrusted inputs
- `devdigest-result.json`: anyone with write access to the target repo (or a PR that alters the runner) can forge it. It is size-limited, schema-validated, matched to the installation's agent, and used only for display/statistics; it never triggers actions (AC-47…AC-49).
- GitHub run metadata (URLs, conclusions, PR numbers): rendered as text and only GitHub `html_url` values are linked.
- PR title, body, branch names, comments: never interpolated into workflow `run:` scripts (AC-21); inside the runner they are wrapped by `wrapUntrusted` + `INJECTION_GUARD` (existing reviewer-core invariant).
- Code checked out from a same-repo PR can modify `.devdigest/**` and run with `OPENROUTER_API_KEY`; accepted risk because such authors already have write access. Fork PRs are skipped (AC-22), and the workflow has no `pull_request_target`.
- Hand-edited workflow: user-owned and installed as given; DevDigest warns that it is no longer checked (AC-25).
- Skill bodies and memory entries are published into the target repo verbatim; the user sees them in Preview before install.

## Open questions
Decisions confirmed by the user (round 1): Q1 pull-based ingest via GitHub API on Refresh; Q2 a new minimal `server/src/modules/ci/`; Q4 `ci_fail_on` per agent, and "Update CI config" = new commit in `devdigest/ci` plus PR per installation; Q5 fork PRs skipped via job `if:` with an explicit warning.

Assumptions (defaults not explicitly confirmed by the user; please review):
- A1 (Q3): 6 files, including `.devdigest/runner/index.js` (copied from the built `agent-runner/dist/index.js`) and an informational `.devdigest/memory.jsonl` (global + repo memory) that the runner does not read yet. The design's `.devdigest/runner.mjs` and "5 generated files" are replaced by this.
- A2 (Q6): Configure changes regenerate the workflow; hand edits are overwritten only after confirmation.
- A3 (design conflicts): SHA-pinned actions instead of `@v4`; Node 22 instead of 20; `reopened` unchecked by default, as in Configure, although the YAML in the mock and the `CiExportInput` default include it.
- A4 (P1): repository selector in step Target from connected repositories; "+ Add repository" opens the wizard at Target.
- A5 (P2): success view with PR link and checklist (secret, required check, fork warning).
- A6 (P3): CI Runs has Refresh, filters (repo, agent, status), "View job ↗".
- A7 (P4): Fail CI on maps to `critical` / `warning` / `never`; `any` is not shown; a notice says changes apply after "Update CI config".
- A8 (P5): only the workflow is editable in Preview.
- A9: "Update CI config" re-commits manifest, skills, memory and runner but leaves the installed workflow untouched (installations store no trigger/post settings); changing triggers or post mode means re-running the wizard for that repo.
- A10: the zip install also records an installation (AC-34), so Refresh can find its runs once the user commits the files.
- A11: edge-case defaults E1–E30 as listed, including the 64 KB artifact limit, ingest of up to 100 new runs per repo per refresh, and not recording skipped or cancelled runs.
- A12: the required check name is `DevDigest Review / review` (workflow `DevDigest Review`, job `review`).

Still open:
- O1: how the server locates the runner bundle (fixed path to `agent-runner/dist/index.js` vs a configurable path); the default is the fixed sibling path, with an error when it is missing (AC-12).
- O2: the GitHub Action setup docs link target in step Install (no such doc exists yet).
