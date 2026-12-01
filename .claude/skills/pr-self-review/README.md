# pr-self-review: design notes

The spec this was built from: [docs/specs/pr-self-review.md](../../../docs/specs/pr-self-review.md).

## How the parts fit

```
/pr-self-review [auto|quick|full|--plan]
  collect.mjs   snapshot (branch commits + staged + unstaged + untracked vs merge-base with origin/main)
                → route files to skills (routing.json) → buckets, spec match, INSIGHTS → prompts   run/plan.json
  checks.mjs    typecheck · test · lint:arch · baseline growth · contract drift · secrets · migration   run/checks.json
  Claude        one subagent per uncached bucket / spec (parallel)                        run/reviews, run/specs
  gate.mjs merge     ids, dedupe, verifier prompts for LLM criticals                           run/merged.json
  Claude        one verifier per uncached critical (parallel)                                  run/verify
  gate.mjs finalize  verification + waivers → verdict → result.json, report.md, pr-summary.md
                     → GitHub status + PR-body block (if HEAD is pushed and gh is installed)

hook.mjs (.claude/settings.json)
  PreToolUse  Bash   gh pr create|merge|ready → allowed only with a fresh full PASS
                     waive.mjs / forging the status / writing gate state → refused
  PreToolUse  Write  result.json, waivers.json, cache/, report.md, pr-summary.md → refused
  PostToolUse Bash   git push / gh pr create → post status, refresh PR summary
```

State lives in `$(git rev-parse --git-path pr-self-review)`, per worktree, never committed:
`run/` (current run, wiped by collect), `cache/` (reviewer, spec and verifier outputs by content hash),
`result.json`, `report.md`, `pr-summary.md`, `waivers.json`, `hook.log`.

## Decisions

| Decision | Why |
|---|---|
| Scripts do everything deterministic; Claude only spawns agents and reports. | Routing, ids, verdict and gate must give the same answer every time and be unit-tested. |
| Central `routing.json` instead of globs in each SKILL.md. | Third-party skills (`fastify-best-practices`, `zod`, …) stay untouched. The coverage check (every skill dir must be routed) keeps it from going stale when a skill is added. |
| `security` runs on every code change; `typescript-expert` only on `reviewer-core` and tsconfigs. | Security is cheap insurance; `typescript-expert` on every TS file would mostly repeat the architecture skills. |
| Severity from a per-skill map (`severity.md`), aligned with the product's `CRITICAL / WARNING / SUGGESTION`. | Leaving CRITICAL to model judgment produced the false blocks a gate cannot afford. |
| Each LLM CRITICAL gets an independent verifier that never sees the reviewer's reasoning. | A blocked PR costs real time; the verifier is asked to be skeptical and checks 4 explicit conditions. |
| Spec findings never block. | A PR may cover part of a spec on purpose. |
| Typecheck/test failures fail fast and cannot be waived. | No point paying for reviewers on code that does not build. |
| The gate requires a `full` result, a clean set of tracked files, the same HEAD and the same diff hash. | A PR contains HEAD only; a review that included uncommitted changes, or an older HEAD, says nothing about it. Untracked files are allowed: they were reviewed too (superset). |
| Waivers are bound to a finding id = hash(skill, rule, file, normalised evidence). | No line numbers, so ids survive unrelated edits; a waiver expires as soon as the offending code changes. |
| The hook refuses `waive.mjs` and writes to gate state when Claude runs them. | "Only the user waives" must be enforced, not just written in SKILL.md. The user's own `! node …` and terminal are not tool calls, so they work. |
| `drizzle-kit generate` against a temp copy of the migrations, with paths relative to `server/`. | No DB needed and the working tree is untouched. drizzle-kit prefixes `./` to `out` (absolute paths break) and exits 0 on some errors, so only "No schema changes" counts as a pass. |
| Plain Node ESM, zero dependencies, `node:test`. | No root package.json exists; the skill must run in any worktree without an install step. |

## One-time GitHub setup (repo admin)

Without this, the hook still guards Claude's `gh pr create/merge`, but GitHub will not stop a merge.

1. Install and log in to the GitHub CLI: `brew install gh && gh auth login`. Without `gh` the skill still reviews
   and gates locally; it just cannot post the status.
2. Open a PR once after a `full` review so the `pr-self-review` status appears on a commit.
3. Settings → Branches → branch protection rule for `main` → **Require status checks to pass before merging** →
   add `pr-self-review`. Or with gh (replaces existing protection settings, so check them first; this command
   was not run while building the skill, so compare it with GitHub's "Update branch protection" API docs):

   ```bash
   gh api -X PUT repos/{owner}/{repo}/branches/main/protection \
     -F required_status_checks[strict]=false \
     -f 'required_status_checks[contexts][]=pr-self-review' \
     -F enforce_admins=false -F required_pull_request_reviews=null -F restrictions=null
   ```

Effect: every new commit, including GitHub's "Update branch", has no status until the review is rerun, so the
merge button stays blocked.

## Limitations

- **The status is self-attested.** Anyone with push rights can post `success` for any commit. This is a discipline
  gate for an honest workflow, not a security control.
- **Hooks cover Claude's tool calls only.** A PR opened by hand is not stopped at creation; its merge still is,
  once branch protection requires the status.
- The hook's Bash checks are pattern-based (best effort): it catches the normal ways of running `waive.mjs` or
  writing state, not every possible shell trick.
- Reviewers are LLMs: they can miss things. Deterministic checks are the hard floor.
- Server DB integration tests (`*.it.test.ts`, Docker) are not run.
- Cost: each reviewer agent pays a fixed ~60k tokens (skill, severity map, files) before the diff matters, so fewer,
  larger buckets are cheaper. Tune `bucketMaxDiffLines` (default 2000) / `autoQuickMaxLines` in `routing.json`.

## Changing it

- New skill: add it to `routing.json` (`include` globs, optional `contentRegex`, `quick: true` if it should run in
  quick mode) and a section to `severity.md`. Otherwise `collect.mjs` exits 3.
- Per skill, optional: `model` (e.g. `"sonnet"` for checklist-style skills; omit to use the session's model, kept
  for security, onion-architecture and react-best-practices), `splitBy: "module"` (one bucket per module, used for
  security), `bucketMaxDiffLines` (overrides the global one). `specModel` sets the spec reviewers' model; CRITICAL
  verifiers always use the session's model.
- INSIGHTS entries are inlined into each reviewer prompt, read from the merge base (an edit on the branch takes
  effect from the next PR, so a change cannot write its own reviewer instructions) and wrapped in
  `<recorded-pitfalls>` before the rules. An entry whose refs all point into `.claude/agents/` is left out of
  buckets that change nothing under `.claude/` (`scripts/lib/insights.mjs`); every other entry is kept.
- Spec matching by branch name is off when the base already has a merge of the branch: new commits there are a
  follow-up, and the feature's spec would come back as "missing".
- Tests: `node --test ".claude/skills/pr-self-review/scripts/test/*.test.mjs"`.
- Evals: `evals/` (same format as the other project skills).
