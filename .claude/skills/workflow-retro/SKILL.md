---
name: workflow-retro
description: "Retrospective of ONE finished multi-agent workflow session (/sdd, /run-plan, any run that launched subagents): how many agents ran, in what order, tokens by role, anomaly flags, duplicated reads, what was hard or easy for each agent, what was missed, and what to change in agents/prompts/plans. Run manually after the workflow, not during it. Use when the user says 'retro', 'workflow retro', 'how did the workflow go', 'how many tokens did the session use', 'which agents ran', or asks to evaluate the agents or the workflow. Not for code lessons (use engineering-insights)."
context: fork
agent: general-purpose
model: sonnet
---

# Workflow retro

Runs in an isolated Sonnet fork on purpose: the retro only reads numbers, so it needs a small context, not
the whole conversation (a long session re-reads ~160k tokens on every call). The fork sees only these arguments:
`--feature <name> [--session <id>] [--feature-dir <dir>]`. If `--feature` is missing, use `adhoc`.

Evaluates **how the workflow ran**, not what it built. Numbers come from a script (no LLM, repeatable);
you only interpret them. Code and package lessons stay with `engineering-insights`.

## 1. Brief check first (cheap)

```bash
python3 scripts/agent/session_report.py report --brief --feature <name> [--session <id>] [--feature-dir <dir>]
```

(`python3 scripts/agent/session_report.py list` shows session ids and subagent counts; default = latest session.)

- Prints one of `ALREADY_ANALYSED`, `CLEAN`, `NEEDS_ANALYSIS` plus a one-line summary, and writes the report skeleton (all tables) to
  `~/.claude/plans/<feature>/runs/<session-id>/retro.md` (outside git) and the data to `retro.json` next to it.
- `ALREADY_ANALYSED`: a retro with `## Interpretation` already exists. Reply with the path and STOP: do not analyse, do not write.
- `CLEAN` (no flags, 0 fix rounds): reply with the one-line summary and the file path. Do not analyse.
- `NEEDS_ANALYSIS`: continue to step 2.
- Cost is `null` until `scripts/agent/tariffs.json` has a tariff with source and date. Never guess a price.

## 2. Interpret (only when NEEDS_ANALYSIS)

Read `retro.md` (the tables) and `retro.json` (`agents[].digest`: short prompt / final report / errors per
agent). Open a transcript (`~/.claude/projects/<proj>/<session>/subagents/agent-<id>.jsonl`) only to confirm a
specific suspicion; never read them all. Answer, each point backed by an agent number or a file:

1. **Difficulties** — repeated launches, error streaks, agents near their turn limit, long loops for a small result.
2. **Easy** — agents that finished in few turns with a clean result, and what made it easy (precise task, locked tests, small scope).
3. **Duplication** — files in "Duplicated reads" and context pasted into several prompts; what could be passed once.
4. **Missed** — compare each agent's task and contract (`.claude/agents/<name>.md`) with its final report: outputs not delivered, spec ACs nobody covered, findings not followed up.
5. **Verification** — fix rounds; the PASS/PARTIAL/FAIL words are a heuristic, confirm against the verifier's report before quoting.
6. **Economy** — against `CONTEXT.md` §9: the top-2 roles by token share (table "Tokens by role") and whether that share was justified; full-suite runs or whole-plan pastes in a task brief; subagents used for a `lite` plan; compare with the previous run. Report numbers only; cost stays `null` without a tariff.
7. **Flags** — each flag: real problem or false alarm, and why.

## 3. Write and return

- **Append** to `retro.md` (do not rewrite or copy the tables): `## Interpretation` with points 1–7, then `## Actions`
  with 3 to 5 concrete changes (which agent file, which prompt line, which plan rule), most valuable first.
  File content in English; your reply in the user's language, conclusion first, short.
- A non-obvious, repeatable lesson goes back to the caller as a **candidate** (title, Insight, Rule, Evidence);
  you do not write `INSIGHTS.md` (subagents never do). The main session adds it to the root `INSIGHTS.md` through
  the `engineering-insights` skill after grepping for a similar entry.

## Rules

- Evidence over impression: every claim names an agent number, a file, a flag or a number from the report.
- Do not change agents, prompts or skills from here: propose them under **Actions** and wait for approval.
- Flags such as `expensive_model` compare with the CURRENT `.claude/agents/<name>.md`; for an older session check `git log` of that file before calling it a problem.
- Do not run this inside a running workflow: the numbers of unfinished agents are partial.
- The script never overwrites a `retro.md` that already has `## Interpretation` (it writes `retro.tables.md`).
