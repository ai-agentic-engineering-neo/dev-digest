# .claude/agents — insights

What the code of this module does not show: lasting facts about it, and the
lessons of past work sessions. Read it before working here. It is the one place
for this knowledge: the `engineering-insights` skill appends to it, and people
edit it.

- **Key Facts** is curated. Edit or remove an entry when it stops being true.
  Format: `### YYYY-MM-DD — short title`, then **What happened**, **Why** and
  **Rule**.
- Every other section is append-only. Add entries, never rewrite or delete
  them; correct one by appending a new dated entry that names it. Format:
  `- YYYY-MM-DD — <specific lesson and the action to take>. Evidence: path:line`

## Key Facts

<!-- Lasting facts about the module, promoted from the sections below. -->

## What Works

<!-- Approaches and solutions that worked here. -->

## What Doesn't Work

<!-- Dead ends and antipatterns. The most valuable section; do not skip it. -->

- 2026-12-06 — Do not test a guard rule by asking the real agent to write an out-of-scope path: its prompt ("you write only …") makes the model refuse before any tool call, so the hook never runs and the probe proves nothing (spec-creator just declined the `docs/` write). Instead create a throwaway `.claude/agents/zz-hook-probe.md` with `tools: Write`, a one-line "do exactly the calls asked" prompt and the same `hooks:` block, run `claude --agent zz-hook-probe --permission-mode acceptEdits -p "Write … to <denied path>, then to <allowed path>"`, read the `PreToolUse:Write hook error: <role> guard: …` line, then delete the probe agent and any file it wrote. Evidence: .claude/agents/spec-creator.md:30

## Codebase Patterns

<!-- Conventions and structure that are not obvious from one file. -->

## Tool & Library Notes

<!-- Quirks of dependencies and tooling. -->

- 2026-12-06 — An agent's frontmatter `hooks:` (PreToolUse → `guard.mjs <role>`) also apply when the agent runs as the main session with `claude --agent <name>`, not only as a subagent: verified, the guard denied a `docs/` write and allowed `server/specs/`. So an agent that needs a live dialogue (`AskUserQuestion` is removed from subagents) can run as the main session and keep its path limits. Evidence: .claude/agents/spec-creator.md:10

- 2026-12-06 — `tools: … Agent(researcher)` in an agent's frontmatter works under `claude --agent <name>`: the agent sees `Agent` and can launch only `researcher` (checked by asking spec-creator for its tool list). Use `Agent(<type>)` instead of a bare `Agent` when an agent may delegate. Evidence: .claude/agents/spec-creator.md:5

- 2026-12-06 — `mcp__claude-artifacts__*` (read_artifact etc.) are not available in a terminal `claude` session: the server is not in `claude mcp list`, and `ToolSearch select:` finds nothing; it exists only in the app host. An agent that lists those tools must also tell the user to give the design as HTML or screenshots when they are missing. Evidence: .claude/agents/spec-creator.md:5

- 2026-12-06 — Claude Code session logs (`~/.claude/projects/<cwd with non-alphanumerics as ->/<session>.jsonl`): an assistant message is written once per content block, each line repeating the same `message.usage`, so usage must be counted once per `message.id` (summing lines over-counts). Subagent logs are separate files, `<session>/subagents/agent-<id>.jsonl` with a `.meta.json` (`agentType`, `description`, `spawnDepth`); a background subagent leaves no token totals in the parent log, so only reading those files gives the real spend (session 2389dfa7: 31.6M tokens in the parent log, 112.6M with subagents). The session total cost is the `cost-state` line, written when the session ends. Evidence: .claude/skills/workflow-retro/scripts/retro.mjs:76

## Decisions

<!-- A decision and the reason for it. -->

- 2026-12-06 — One owner per verification run: the implementer and test-writer run only the narrow check of what they wrote (through `scripts/check.sh`, with test-file filters), the plan-verifier runs the whole-change verification once, the main session runs build, Docker-backed and e2e. Before this the implementer ran every Verification command even for "S1–S3", so a multi-agent run repeated the full suites and `next build` once per step and again in the verifier. Do not add a whole-suite run back to an agent that is not the verifier. Evidence: .claude/agents/implementer.md:168

- 2026-12-06 — The implementer, test-writer and architecture-reviewer preload no skills: a `skills:` preload is paid on every run (onion + frontend-architecture is ~23 KB, half of it unused in a one-package lane), and the plan's `Skills:` line already names what a step needs. Multi-agent runs are split per package lane, not per step, in one working tree — per-step agents re-read the plan, AGENTS and skills each time, and a worktree has no `node_modules`. Evidence: .claude/skills/run-plan/SKILL.md:52

## Recurring Errors & Fixes

<!-- An error seen more than once, with its fix. -->

## Session Notes

<!-- One dated line per work session. -->

- 2026-12-06 — Added `spec-creator` (specs only, EARS, design review, interview or draft mode) and renamed `planner` → `implementation-planner` (plans only, requirements review, multi-agent vs single-agent question); guard roles and tests updated.
- 2026-12-06 — Workflow audit applied: `scripts/check.sh` (quiet lanes), `run-plan` orchestrator skill, plan-verifier before the reviewers with a re-check mode, self-contained one-package plan steps (`Context:`, `Tests:`, `Lane:`), no preloads in implementer / test-writer / architecture-reviewer.
- 2026-12-06 — L05 lab part A: orchestrator named `run-plan` (runs only `Status: approved` plans, budget via `concurrency=` / `e2e=`), plan-verifier AC → step → test → commit matrix as the last agent, new `workflow-retro` skill with `scripts/retro.mjs` (shallow / deep) and `docs/retros/ledger.md`.

## Open Questions

<!-- What is still unresolved. -->
