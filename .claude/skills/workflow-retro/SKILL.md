---
name: workflow-retro
description: Use after a pipeline run (/run-plan, a multi-agent build, a long session with subagents) or on "retro", "how much did that cost", "where did the tokens go", /workflow-retro [deep] - measures the session from the logs on disk (tokens, cache read, tool calls, duration, concurrency, per agent, nested subagents included), names concrete actions to make the next run cheaper, and appends one row to docs/retros/ledger.md.
---

# Workflow retro

The numbers come from `scripts/retro.mjs`, not from you. You read its report,
choose the actions, and append the ledger row. `S` is
`.claude/skills/workflow-retro/scripts`; run from the repo root.

## Modes

| Mode | Command | Reads | Use |
|---|---|---|---|
| shallow | `node $S/retro.mjs [<session>]` | the parent session log only | a session with no subagents; a quick look |
| deep | `node $S/retro.mjs [<session>] --deep` | the parent log and every `<session>/subagents/agent-*.jsonl`, nested ones included | any pipeline run — the default for `/run-plan` |

Shallow is not a cheaper version of the same answer. The parent log holds the
main session's own usage; a background subagent leaves no totals in it, so a
shallow report of a multi-agent run can miss most of the spend, and says so
("none for N"). The ledger row is always computed in deep mode.

`<session>` is a session id or a path to its `.jsonl`; with none, the most
recently written session of this project
(`~/.claude/projects/<project>/`) — the current one when you run this at the
end of a run. A run that is only part of a session is cut out with
`--since <ISO> --until <ISO>`.

## Steps

1. **Measure.** Run deep mode with the output in the scratchpad, not in the
   conversation: `node $S/retro.mjs --deep > <scratchpad>/retro.md`, then read
   that file. Add `--json` when you need to compute something the report does
   not show.
2. **Check the measurement.** The "Check" line says what share of the
   session's own cost record the logs account for; well under 100% means logs
   are missing (a cleaned-up subagent, another session) — say so in the
   result. `Cost: n/a` means the session has no cost record yet (it is
   written when the session ends) or a window was given: report tokens, and do
   not estimate dollars yourself. A `--pricing <file.json>` with USD per
   million tokens per model (`input`, `cacheWrite5m`, `cacheWrite1h`,
   `cacheRead`, `output`) is the only other source of a cost.
3. **Turn findings into actions.** Each section of the report maps to a kind
   of action. An action names the file to change and the number that
   justifies it; "optimise context" is not an action.

   | Report shows | Action |
   |---|---|
   | A file read by 3+ agents | Remove the duplicate: quote the needed lines in the plan step's `Context:`, or have one agent read it and pass the fact on — name the file and the agents |
   | A skill loaded by 3+ agents, or large startup context on every agent of a role | Preload the shared file once where every run needs it, or drop a preload half the runs do not use — name the skill and the agent file |
   | One role with most of the tokens and many tool calls | Split the overloaded role, or give it narrower steps — name the role and its share |
   | A command run by several agents, or many times | Give the run one owner (the plan-verifier for whole-suite checks) — name the command |
   | A heavy tool result | Make the command quiet (`scripts/check.sh`, a filter, `head`) or read a range, not the file — name the command or file |
   | Peak concurrency high and cache-read share low | Lower `concurrency` in `/run-plan`: parallel agents started cold pay cache writes instead of reads |
   | Main session with a large share | Pass paths and ids, not reports; keep command output out of the conversation |

   Pick the three with the largest numbers behind them. If an action from an
   earlier ledger row shows up again, say that it was not applied.
4. **Report** to the user: the totals line, the per-role table, the check
   line, the three actions with their numbers, and what was not measured.
5. **Ledger.** Append one row (the script creates
   `docs/retros/ledger.md` with its header when it is missing):

   ```sh
   node $S/retro.mjs ledger --feature "<feature or plan slug>" --actions "1) …; 2) …; 3) …"
   ```

   Pass the same `<session>`, `--since` and `--until` as in step 1. One row
   per run; do not edit earlier rows.

## What the numbers mean

- **Tokens** = fresh input + cache write + cache read + output, over every
  API call. Cache read is most of it and is the cheapest kind; compare runs
  by cost and by output tokens as well as by this total.
- **Startup context** — the size of an agent's first request: its prompt,
  preloaded skills, tool definitions and the delegation. It is paid by every
  agent of that role before any work.
- **Peak context** — the largest request of the agent; near the model's
  window means the role holds too much.
- **Cost per agent** — the session's recorded cost per model, split between
  agents by weighted tokens. The session total is exact; the split is an
  estimate.
- **Peak concurrency** — the most subagents alive at the same moment, from
  their first and last log lines.

Tests: `node --test .claude/skills/workflow-retro/scripts/retro.test.mjs`.
