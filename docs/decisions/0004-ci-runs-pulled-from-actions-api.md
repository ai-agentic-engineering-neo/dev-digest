# 0004 — CI runs are pulled from the GitHub Actions API, not pushed to a public ingest endpoint

- Status: accepted
- Date: 2026-12-20
- Evidence: [server spec SPEC-06](../../server/specs/M6-export-to-ci.md) (Q2, AC-29 to AC-33, non-goals), [plan](../plans/m6-export-to-ci.md)

## Context
An exported agent reviews pull requests inside the target repository's GitHub
Actions, outside the studio. The studio is local-first: it runs on the
developer's machine and has no public address.
The runner uploads a `devdigest-result.json` artifact; the studio must learn
about finished runs to show them on the CI tab and on `/ci-runs`. The result
file is produced by a workflow that a pull request can influence, so it is
untrusted input.

## Decision
We will pull. The studio lists completed runs of `devdigest-review.yml` through
the GitHub Actions API, downloads the `devdigest-result` artifact of each run it
has not stored, and validates it before storing it. The refresh runs when the
user opens or refreshes the CI Runs page (`POST /ci/refresh`, automatic every 60
seconds while the tab is visible). The runner makes no call to the studio.

Ingest is at most once per GitHub run id: the `ci_runs` row is claimed first
(unique `github_run_id`), then the `agent_runs` row is written through the
reviews module, then the two are linked; a failed second step releases the
claim. Identity fields (PR number, commit, link, time) come from the run object
and never from the artifact. See
[ci-export.md](../ci-export.md#how-runs-come-back).

## Consequences
- The studio needs no public URL, no shared secret and no new unauthenticated
  route. The only credential involved is the studio's own GitHub token, which
  now also needs the Actions read permission.
- Runs appear on refresh, not at once. A refresh costs GitHub API calls per
  installation: at most 3 + 2 per run while the installation is not yet active,
  and 1 + 2 per run once it is (the plan's budget). A 30 second debounce on
  automatic refreshes keeps this inside rate limits.
- Runs that finished while the studio was closed are still found, up to the
  latest 50 per installation per refresh.
- The studio depends on GitHub's artifact retention: an expired artifact cannot
  be ingested.
- The artifact is size-capped, schema-validated and scanned for credential
  shapes before use, and runs from forks or without a PR are never downloaded.

## Alternatives considered
- A public ingest endpoint the runner posts to — needs a tunnel or a hosted
  studio and a secret in the repository, and accepts input from anyone who can
  reach it. The spec lists a push or webhook ingest as a non-goal.
- A GitHub webhook to the studio — same reachability problem and a webhook
  secret to manage.
- The runner commits its result to the repository — writes to the target
  repository on every run and needs a write token in CI.
