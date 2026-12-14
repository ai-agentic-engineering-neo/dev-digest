# Design: Export review agent to CI (GitHub Actions)

Transcribed from a pasted image; not the original. Five screenshots, dark UI, relayed as a text description by the caller.

## Screen 1 — Agents page, CI tab
- Agents page, agent "Security Reviewer" selected.
- Tabs: Config, Skills, Context, Evals, Stats, CI (CI is new and active).
- Header "CI deployment" with a green badge "Active in 2 repos".
- Buttons: "Update CI config" (secondary), "Add to CI" (primary).
- Card "Fail CI on": text "Exit non-zero when a finding at or above this severity lands. Pair with a required status check to block merges." Segmented control: Critical | Warning + | Never (Critical selected).
- Installation rows:
  - `acme/payments-api` [GitHub Actions] [succeeded] "4m ago"
  - `acme/billing-worker` [GitHub Actions] [succeeded] "1h ago"
  - Dashed row "+ Add repository".
- Left sidebar: new item "CI Runs" under GLOBAL, after "Agent Performance".

## Screen 2 — Export to CI modal, step 1 Target
- Modal title "Export to CI", subtitle "Run Security Reviewer automatically on pull requests".
- Stepper: Target → Preview → Configure → Install (step 1 active).
- Target cards:
  - GitHub Actions — "Runs on pull_request events" — badge "recommended" — selected.
  - CircleCI — "config.yml job" (dimmed).
  - Jenkins — "Pipeline stage" (dimmed).
  - Generic CLI — "devdigest review --pr" (dimmed).
- Button "Continue".

## Screen 3 — Step 2 Preview
- Left list "FILES TO CREATE":
  - `.devdigest/agents/security-reviewer.yaml`
  - `.devdigest/skills/secret-leakage-gate.md`
  - `.devdigest/skills/lethal-trifecta.md`
  - `.devdigest/memory.jsonl`
  - `.github/workflows/devdigest-review.yml`
- Right pane: code view of the selected file with an "editable" badge.
- Workflow shown:
  - `name: DevDigest Review`
  - `on: pull_request: types: [opened, synchronize, reopened]`
  - job `review` on `ubuntu-latest`
  - steps `actions/checkout@v4`, `actions/setup-node@v4` (node 20)
  - step "Run DevDigest review": `node .devdigest/runner.mjs review --agent secu...` with an `env:` block.
- Buttons: Back / Continue.

## Screen 4 — Step 3 Configure
- "Trigger" chips: `pull_request:opened` (checked), `pull_request:synchronize` (checked), `pull_request:reopened` (unchecked).
- "Post results as" radios: GitHub review (recommended, default), PR comment, None (exit code only).
- Info box: "To block merges: set Fail CI on (CI tab) so the run exits non-zero, then add a required status check in the repo's GitHub branch protection. No GitHub App needed."

## Screen 5 — Step 4 Install
- Option card (recommended): "Open a PR with these files" — "DevDigest opens a PR in acme/payments-api titled "Add DevDigest CI review" with the 5 generated files."
- Option card: "Copy files as a zip — add them manually".
- Link: "Need help? See the GitHub Action setup docs →".
- Buttons: Back / "Install" (primary).
