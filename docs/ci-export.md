# Export an agent to CI

Run one DevDigest review agent on every pull request of an imported
repository, inside that repository's own GitHub Actions. The studio does not
review anything in this mode: it generates the files, opens a PR with them, and
later pulls the finished runs back so they show up in the studio.

This page is the target of the "GitHub Action setup docs" link in the export
wizard. For the code behind it see the [server architecture](../server/docs/architecture.md#export-to-ci-m6),
the [route list](../server/README.md#export-to-ci-m6) and the
[runner README](../agent-runner/README.md). The decision to pull runs instead of
receiving them is in [ADR 0004](decisions/0004-ci-runs-pulled-from-actions-api.md).

## Before you start

You need:

- the repository imported in the studio (the wizard offers only imported repositories);
- a studio GitHub token with enough permissions (below);
- an OpenRouter key for the repository's Actions (below);
- a built runner bundle on the machine that runs the API: `cd agent-runner && pnpm install && pnpm build`.
  Without it the export answers `409 runner_bundle_missing`. The API reads
  `agent-runner/dist/index.js`; set `DEVDIGEST_RUNNER_BUNDLE` to use another path
  ([env vars](../server/README.md#environment)).

### Studio token permissions

The token you save in Settings is used for both the export and the run import.
With a fine-grained personal access token, grant on the target repository:

| Permission | Level | Used for |
|------------|-------|----------|
| Contents | Read and write | creating the `devdigest/ci` branch and committing the files |
| Pull requests | Read and write | opening the PR |
| Workflows | Read and write | committing `.github/workflows/devdigest-review.yml` |
| Actions | Read | listing workflow runs and downloading the result artifact |

A classic token needs the `repo` and `workflow` scopes. Without workflow write,
GitHub refuses the commit and the export answers `502 github_refused` with
GitHub's own message; nothing is stored and the zip download still works.

## Set it up

1. Open **Agents**, pick the agent, open the **CI** tab and choose **Add to CI**.
   The tab is also reachable as `?tab=ci`.
2. **Target**: choose GitHub Actions and the repository. The other targets are
   shown as "coming soon".
3. **Preview**: read the files that will be created. Every file except the
   runner can be edited here; an edited file is marked "edited".
4. **Configure**: pick the triggers (default: `opened`, `synchronize`) and how
   results are posted: a GitHub review (default), a PR comment, or nothing.
   Only a GitHub review carries a verdict.
5. **Install**: choose **Open a PR with these files** or **Download files as a
   zip**. The PR opens from `devdigest/ci` against the repository's default
   branch. The studio never writes to the default branch. Exporting again
   reuses the open PR.
6. Add the `OPENROUTER_API_KEY` secret (next section).
7. Merge the PR. The workflow is active once it is on the default branch.

One repository can have one agent installed. Exporting a second agent to the
same repository answers `409 repo_has_other_agent` and names the first one.

The export refuses files that contain a credential-shaped value (`sk-…`,
`ghp_…`, `github_pat_…`, `AKIA…`, `AIza…`, a PEM private-key header) with
`422 secret_in_bundle` and the file path. The runner file is not scanned.

### The `OPENROUTER_API_KEY` secret

The studio does not write repository secrets. In the target repository open
**Settings → Secrets and variables → Actions → New repository secret** and add
`OPENROUTER_API_KEY`. The generated workflow reads it as
`${{ secrets.OPENROUTER_API_KEY }}`; the key is never written into any file the
export creates. The runner calls OpenRouter only, so the agent's model id must
be one OpenRouter can resolve.

## Block merges on findings

The runner exits non-zero when the agent's **Fail CI on** setting is met by a
grounded finding. That fails the `review` job; it does not block a merge by
itself. To block merges:

1. Set **Fail CI on** on the agent's CI tab (Critical, Warning +, or Never).
   The value `any` is set on the Config tab. A change marks installations
   "Outdated" until you press **Update CI config**.
2. In the repository open **Settings → Branches** (or Rulesets), edit the rule
   for the default branch and add the `review` job of the "DevDigest review"
   workflow as a required status check.

A run that fails for another reason (invalid manifest, model error, diff fetch
error) also exits non-zero and so also fails the check.

## What the generated workflow does

The workflow is `.github/workflows/devdigest-review.yml`, rendered by
`server/src/modules/ci/workflow.ts`. It starts with `# devdigest-workflow: v<N>`,
the generator version the studio compares against to mark an installation
outdated. It runs on `pull_request` with the triggers you chose and never on
`pull_request_target`.

```mermaid
flowchart TD
  A["pull_request event"] --> B{"head repo equals<br/>this repository?"}
  B -->|"fork PR"| X["job skipped"]
  B -->|"same repo"| C["checkout + setup-node 22"]
  C --> D["restore .devdigest from<br/>the PR's base commit"]
  D --> E{"runner file<br/>exists?"}
  E -->|"no (export PR itself)"| F["notice, exit 0"]
  E -->|"yes"| G["node .devdigest/runner/index.js"]
  G --> H["upload devdigest-result.json<br/>(if always)"]
  F --> H
```

- **Fork guard.** The job runs only when
  `github.event.pull_request.head.repo.full_name == github.repository`. A fork
  PR gets no job, because fork runs do not receive the Actions secrets and its
  author controls the files.
- **Restore from the base commit.** A step fetches the PR's base SHA, deletes
  `.devdigest/` and checks it out from the base. The review therefore runs the
  agent definition, skills and runner that are already on the target branch, never
  the copies a PR author may have changed in the PR.
- **The export PR is skipped.** The base commit of the export PR has no
  `.devdigest/runner/index.js`, so the review step prints a notice and exits 0.
  The run succeeds without an artifact, and the studio ignores it.
- **Least privilege.** `contents: read` always; `pull-requests: write` unless
  you chose to post nothing, then `read`. Only `actions/*` actions are used.
- **No outside text in shell.** Every `run:` block is a constant. The base SHA
  and PR number reach the shell only through `env:`.
- **Result artifact.** The last step uploads `devdigest-result.json` as the
  artifact `devdigest-result`, even when the review step failed.

The runner itself (diff, prompt, grounding gate, deterministic verdict) is
described in the [runner README](../agent-runner/README.md).

## How runs come back

The studio pulls; GitHub never calls the studio. Open **CI Runs** in the sidebar
(`/ci-runs`); the agent's CI tab shows that agent's runs too. The CI Runs page
refreshes by itself every 60 seconds while the browser tab is visible, and
**Refresh** forces one. Each refresh
(`POST /ci/refresh`):

1. checks every installation of the workspace, unless it was checked within 30
   seconds (an automatic refresh only);
2. while an installation is not yet `active`, looks for the workflow file on the
   default branch, then for the open `devdigest/ci` PR, and sets the state
   `active`, `pr_open` or `pr_closed`;
3. lists the latest completed runs of `devdigest-review.yml` (at most 50) through
   the GitHub Actions API;
4. for each run not seen before, downloads the `devdigest-result` artifact and
   stores one `ci_runs` row and one `agent_runs` row (`source = 'ci'`, no PR).

The identity of a run (PR number, commit, link, time) comes from the Actions run,
never from the artifact. A run is stored at most once, keyed by its GitHub run
id. Runs from forks, runs without a PR, and `skipped` runs are never stored.

| Outcome | Stored as |
|---------|-----------|
| valid artifact, findings | status `succeeded` |
| valid artifact, no findings | status `no_findings` |
| run failed and uploaded nothing | `failed`, reason `no_artifact` |
| artifact over 64 KB, not valid, or credential-shaped | `failed`, reason `invalid_artifact` |
| run `success` without an artifact (the export PR) | not stored |

Ingested runs do not appear in a pull request's run history in the studio; they
have no PR row. The studio itself makes no LLM call for any of this.

## Update an installed agent

When you edit the agent (prompt, model, skills, **Fail CI on**) its
installations show "Outdated". **Update CI config** regenerates the files from
the options stored at export time and opens or updates the PR again. It
overwrites manual edits you made in the wizard.

## Not covered

- CircleCI, Jenkins and the generic CLI targets are listed in the wizard but
  disabled.
- Webhook or push ingest, and writing repository secrets from the studio, do
  not exist.
- Whether `pull-requests: write` alone is enough to post a PR comment
  (`post_as = pr_comment`) is not confirmed against live GitHub; the
  [plan](plans/m6-export-to-ci.md#risks-and-open-questions) lists it as a risk.
