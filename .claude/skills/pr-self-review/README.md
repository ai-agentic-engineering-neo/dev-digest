# pr-self-review

Local gate that reviews your uncommitted + unpushed changes against the project's skills **before** a PR is opened. Critical finding => `BLOCKED`.

## Use

- Manually: `/pr-self-review` (optionally with a base branch).
- Automatically: a `PreToolUse` hook (`.claude/settings.json`) runs `scripts/gate.sh` on every `gh pr create` and refuses unless a fresh, non-blocked report exists.
- Check by hand: `.claude/skills/pr-self-review/scripts/gate.sh --check; echo $?` (0 = ok, 2 = blocked/stale/missing).

Requires: `git`, `jq`, `gh` (optional, for PR base detection).

## Layers

1. `static-checks` — deterministic regex/file rules (no LLM, no false "creativity").
2. `run-checks` — typecheck of touched packages.
3. LLM subagents — one per (skill x file group), judging **added lines only**.
4. `finalize` — deterministic verdict; the model cannot approve itself.

## GitHub-side enforcement (optional)

The hook only protects the local `gh pr create` path. To make merge impossible, publish the verdict as a commit status and mark it required in branch protection:

```bash
SHA=$(git rev-parse HEAD)
STATE=$([ "$(jq -r .verdict .claude/pr-self-review/last-report.json)" = PASS ] && echo success || echo failure)
gh api repos/{owner}/{repo}/statuses/$SHA -f state=$STATE -f context=pr-self-review \
  -f description="critical: $(jq -r .counts.critical .claude/pr-self-review/last-report.json)"
```

Then Settings -> Branches -> require status check `pr-self-review`. (Not set up yet: needs repo admin.) A local status can be forged by anyone with push rights; for a trust-nothing gate move the review into CI.

## Files

- `SKILL.md` — workflow and rules for the agent
- `references/` — routing table, severity, formats, calibration
- `scripts/` — `collect-diff`, `static-checks(.awk)`, `run-checks`, `finalize`, `fingerprint`, `gate`
