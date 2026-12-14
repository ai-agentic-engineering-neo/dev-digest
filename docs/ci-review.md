# CI review

Every pull request from a branch of this repository runs the **DevDigest Review**
workflow (`.github/workflows/devdigest-review.yml`).

- It runs the agent defined in `.devdigest/agents/` on the pull request diff.
- The review is posted on the pull request as a GitHub review.
- The check fails only when the agent reports a **CRITICAL** finding
  (`ci_fail_on: critical`). WARNING and SUGGESTION findings never block a merge.

The workflow needs the `OPENROUTER_API_KEY` repository secret. Pull requests from
forks are skipped, because they cannot read repository secrets.
