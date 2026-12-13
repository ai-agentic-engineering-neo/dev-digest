---
name: run-plan
description: 'Use when executing an approved Development Plan from docs/plans/ in the main session - "build the plan", "implement docs/plans/x.md", "run the plan", /run-plan <path> - to drive the project subagents in a fixed order (test-writer tdd, implementer per package lane, plan-verifier, fixes, reviewers, doc-writer, final plan-verifier matrix, workflow-retro) with cheap hand-offs. Runs only a plan whose header says Status: approved. Not for writing a spec or a plan, and not for a change that has no plan file.'
---

# Run a plan

You are the main session and the only orchestrator: no subagent starts
another. You pass paths and ids between agents, decide what runs next from
each report's status line, and write almost no code yourself. The order below
is fixed; do not improvise another one.

Agents and their limits: [`.claude/agents/README.md`](../../agents/README.md).

## Hand-off rules

- **Paths and ids, not content.** A delegation is one or two lines: the plan
  path, the step ids or row numbers, the base ref. Never paste the plan, a
  spec, a diff or a previous report into a delegation; the agent reads files.
  The one exception: the verifier's own earlier report on a re-check.
- **Do not read what an agent will read.** Open the plan's header,
  "Execution" and the step titles with their `Lane:`; leave the steps'
  bodies, the specs and the code to the agents.
- **Do not repeat a run.** The implementer runs each step's narrow check;
  the plan-verifier runs the whole-change verification once. You run only
  what neither may run (step 5).
- **Relay little.** After each agent tell the user its status line and what
  runs next, not its report.
- **Stop on a decision.** A `BLOCKED` step that needs a design or scope
  decision, or a plan that contradicts the code, goes to the user (and the
  `implementation-planner` for a plan change). Do not patch the plan in
  flight and do not let the implementer redesign it.

## Steps

### 1. Preconditions

- The plan exists, has `## Steps`, and its header says `Status: approved`.
  A `draft` plan is not run: the user approves a plan by saying so, and only
  then is the header changed to `Status: approved — <date>` (by the main
  session, on the user's word; never by you on your own). Stop and ask.
- Every spec the plan links has `Status: approved` and no
  `[NEEDS CLARIFICATION]` marker. Otherwise stop and name what is missing.
- Budget: read "Budget for a run" below and settle `concurrency` and `e2e`
  before the first agent starts.
- `git status --short`: tell the user about uncommitted changes in files the
  plan's steps name before anything is written.
- Read the plan's `Execution mode` and "Execution" section. Group the steps
  by `Lane:`; in a plan without lanes, group by the step's package, and treat
  a step that spans packages as its own sequential group.

### 2. Tests first — multi-agent plans with `Agent: test-writer (tdd)` steps

`test-writer`: `docs/plans/<slug>.md S<n> S<m> — mode tdd`. One call for all
tdd steps of a package; packages in parallel. Expected result: tests that
fail for the stated reason.

### 3. Build

- **multi-agent**
  1. `implementer`: `docs/plans/<slug>.md S1` — the contracts lane, alone,
     first. Every other lane type-checks against it.
  2. Then one `implementer` per remaining lane, started together in one
     message — as many at a time as `concurrency` allows, the rest after
     them: `docs/plans/<slug>.md S2 S3` (server),
     `… S4 S5` (client), `… S6` (mcp-server). Same working tree, no
     worktrees: lanes do not share files, and a worktree has no
     `node_modules`. If two lanes do share a file, run them one after the
     other.
- **single-agent** — one `implementer`: `docs/plans/<slug>.md`.

Read each Implementation Report's `Status`:

| Status | Do |
|---|---|
| `DONE` | go on |
| `PARTIAL`, `BLOCKED` on a mechanical cause (a missing dependency, Docker down) | fix the cause, send the same steps again |
| `BLOCKED` on a plan or design question | stop; ask the user |

Collect every "INSIGHTS — to record" line; you write them in step 9.

### 4. Verify — before any review

`plan-verifier`: `docs/plans/<slug>.md` (add `base <ref>` when the branch
does not target `main`).

| Verdict | Do |
|---|---|
| `VERIFIED` | go to step 5 |
| `GAPS` | send each gap to the agent its row names — `implementer`: `docs/plans/<slug>.md — fix gaps #4 #7 of the plan verification: <the two gap lines>`; `test-writer` (mode `cover`) for a missing or weak test. Then `plan-verifier`: `docs/plans/<slug>.md — recheck: #4 #7` with its earlier report. |
| `INCOMPLETE` | do what the `cannot verify` rows name, or tell the user why it cannot be done |

After two fix rounds with gaps left, stop and show the user the remaining
rows.

The verifier comes first because a review of code that still misses a step is
wasted, and the fix for a gap is new code the reviewers would have to read
again.

### 5. What only the main session runs

From the verifier's "Main session runs" list, each once, with the output kept
out of the conversation (`… > "$TMPDIR/build.log" 2>&1; echo "exit=$?"`, then
`tail -n 40` only on failure):

- `cd client && pnpm build` — when `client/` changed and `pnpm dev` is not
  running there (they share `.next`);
- `scripts/check.sh server it` — when `*.it.test.ts` changed and Docker is
  up;
- `./scripts/e2e.sh` — when the plan names e2e flows that may break.

A failure goes to the `implementer` with the failing lines.

### 6. Review — only when the change earns it

Run `architecture-reviewer` and `security-reviewer` together, in one message,
each with the base ref, when the plan does any of: adds a module, a
`@devdigest/shared` contract, a table or migration, an LLM call or a
cross-package dependency; or reads untrusted input (PR or repo content, user
input that reaches a path, a shell or a URL). Run only the one that applies
when only one does.

Otherwise skip both: `/pr-self-review` applies the same lenses before the
pull request, and a second identical review buys nothing.

`BLOCKING` → `implementer`: the criticals, by rule id and `file:line` → then
`plan-verifier` re-check for the packages the fix touched. Warnings go to the
user as a list; fix them only when the user says so.

### 7. Documentation

`doc-writer`: `docs/plans/<slug>.md` — when the change adds behaviour a
reader of the docs needs (a route, an env var, a page, a module, a decision
worth an ADR). Skip it for a fix or a refactor.

### 8. Final matrix — the plan-verifier is the last agent

When the user wants the work committed, commit first (one commit per stage
when the task asks for it), so the matrix can name commits. Then
`plan-verifier`: `docs/plans/<slug>.md — matrix` (with its earlier report).
It returns the `AC → step → test → commit` matrix and the open rows. An open
row is fixed before the pull request, or accepted by the user by name. Save
the report where the task asks for one.

### 9. Close

- Set the plan header to `Status: implemented` (with the date).
- Ask the user whether the linked specs move to `Status: implemented`; on
  yes, change the status line and add a Changelog line in each.
- Record the collected insights once, with the `engineering-insights` skill
  (root `AGENTS.md` requires it at the end of a task).
- Run the `workflow-retro` skill in `deep` mode for this session and append
  its row to `docs/retros/ledger.md`.
- Report to the user: the verifier's verdict, the reviewers' verdicts or
  "skipped — covered by /pr-self-review", what was not run and why, and the
  files changed. Do not commit or open a pull request unless asked; the pull
  request goes through `/pr-self-review`.

## Budget for a run

The limits depend on the user's plan and dashboard, so none is fixed here.
They come from the invocation — `/run-plan docs/plans/x.md concurrency=2
e2e=skip` — and when it gives none, ask once before step 2.

- `concurrency=<n>` — how many subagents run at once (lanes in step 3,
  reviewers in step 6). On the first runs of a new pipeline recommend `1` or
  `2`: a parallel burst multiplies spend before anyone has seen one run's
  cost.
- `e2e=skip | listed | all` — `skip` leaves `./scripts/e2e.sh` out and says
  so in the final report; `listed` (the default) runs it only when the plan
  names flows that may break.
- Never part of a budget cut: each step's `Check`, the plan-verifier's
  whole-change run (`scripts/check.sh`: typecheck, lint, deps, unit tests)
  and the final matrix. Without them nobody can tell whether the pipeline
  itself works.
- Models are set per agent in `.claude/agents/*.md` (`model:`); the table is
  in the agents README. Change a model there, not per run.

## What costs tokens here, and what to do instead

| Costly | Instead |
|---|---|
| One implementer per step | One per package lane: the plan, the package rules and the skills are read once per lane |
| Every agent running the whole test suite | Step checks with file filters; one whole-change run by the plan-verifier |
| Raw `vitest`, `tsc` or build output in a conversation | `scripts/check.sh` (one line per passing lane, a tail on failure) |
| Pasting reports and plans between agents | Paths, step ids and row numbers |
| Reviewing before verifying | Verify, fix, then review once |
| Both reviewers on every change | Only for the triggers in step 6; the gate covers the rest |
