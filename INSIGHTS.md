# Insights (cross-module)

Lessons that cost time. One entry per lesson, newest first: what happened → what to do.
Module-specific lessons go in `<module>/INSIGHTS.md`. Promote the ones that bite
repeatedly to "Gotchas" in the relevant CLAUDE.md.

- **[Mistake] A pr-self-review security reviewer ran its exploit in the real repo.** To prove `sort --compress-program=sh` it piped `server/pnpm-lock.yaml` into `sh` from the repo root; lockfile lines ran as shell commands and left empty files (`=18.0.0}` …) in the root → after a security review run `git status --short` and inspect any new untracked file before deleting it; an exploit check belongs in a scratch copy, never on repo files. (2026-11-30, chore/researcher-agent)
- **[Mistake] Command-text guards never converge.** Two `/pr-self-review full` passes over `.claude/agents/hooks/` each found new bypasses in already-reviewed code (letter case on macOS, Grep on `.env`, symlinks, `git grep -O<cmd>`, zsh `*(e:…:)`/`=(…)`, `>&2x`, `${IFS}`/brace expansion), because bash and zsh spell one command many ways → fix the cheap high-impact ones with a test each, list the rest under "Known limits" in `.claude/agents/README.md`, and put real boundaries in the sandbox or `permissions.deny`, not in more regex. The user's shell is zsh: test guards against zsh syntax too. (2026-11-30, dccf226, f91a4e9)
- **[Context] pr-self-review picks a spec named in a commit message.** A branch whose commits only mention `pr-self-review` got `docs/specs/pr-self-review.md` as its spec, and every run added 15–23 "missing" WARNINGs for work already on main → when the branch has no spec of its own, avoid naming another feature's spec slug in commit messages, and read spec "missing" warnings against the diff before acting. (2026-11-30, chore/researcher-agent)

- **[Mistake] A subagent's SubagentStop hook fires only after its report was delivered.** Subagents finish by calling `SubagentHandback`; a Stop hook in their frontmatter runs afterwards, and its exit 2 no longer makes the agent continue, so report checks there were silently useless → run report/finish checks on PreToolUse with matcher `SubagentHandback` (report in `tool_input.message`, exit 2 blocks delivery and the agent fixes it; that input has no `agent_transcript_path`, derive `<session>/subagents/agent-<agent_id>.jsonl` from `transcript_path`), and keep only must-happen side effects in Stop. (2026-11-29, Claude Code 2.1.332, `.claude/agents/hooks/lib/hook-input.mjs`)
- **[Context] Agent frontmatter is read once per session.** Editing an existing `.claude/agents/*.md` (hooks, tools) changes nothing until the next session, while a new agent file is registered after the user's next message → test hook changes with a temporary new agent file, or restart the session, before concluding a hook doesn't fire. (2026-11-29, Claude Code 2.1.332)
- **[Decision] Enforce subagent limits with `tools` and frontmatter hooks, not `permissionMode`.** A subagent's `permissionMode` is ignored when the main session runs in `auto`/`acceptEdits`/`bypassPermissions`, granting Bash makes a "read-only" agent writable, and on-demand skills are only a prompt rule → keep an explicit `tools` allowlist (no `Agent`, so no nesting), guard Bash/edits in a PreToolUse hook, and verify skill use in a Stop hook, as in `.claude/agents/hooks/` (skill check reuses `pr-self-review/routing.json` + `agent_transcript_path`). (2026-11-29, .claude/agents/implementer.md)
  - 2026-11-29 stale: "verify skill use in a Stop hook" only works at hand-back (PreToolUse `SubagentHandback`); see the SubagentStop entry above.
- **[Context] Home-task features were stripped, not never built.** Commit `e07efea` "chore: cleanup before home tasks (#11)" removed working code (e.g. the PR-list FINDINGS column) but left helpers (`rollupSeverities` in `server/src/modules/pulls/status.ts`) and "intentionally not surfaced" comments → before planning a task, run `git log -S <symbol>` / `git show e07efea` to find the earlier implementation and its leftovers, and don't read those comments as product decisions. (2026-11-22, e07efea)
- **Duplicated Zod contracts drift.** `server/src/vendor/shared` and `client/src/vendor/shared`
  differ in `adapters.ts`, `contracts/eval-ci.ts`, `knowledge.ts`, `productionize.ts`, `trace.ts`.
  → Update both copies on any contract change; consider a sync check in CI.
  - 2026-11-21 confirmed: the run-cost change needed identical edits in `contracts/trace.ts` and
    `contracts/platform.ts`; `platform.ts` is byte-identical today and `trace.ts` differs only in comments.
  - 2026-11-22 confirmed: the severity-counters change needed identical edits in `contracts/findings.ts`
    (`SeverityCounts`) and `contracts/platform.ts` (`PrMeta.finding_counts`); both byte-identical afterwards.
  - 2026-11-29 confirmed: client copy still lacks `openrouter` in provider enums and `AgentManifest`/`AgentVersion`
    (`adapters.ts`, `eval-ci.ts`, `knowledge.ts`, `productionize.ts`); sync plan in docs/improvement-plan-2026-11.md (2.10).
- **`docker compose down -v` wipes the dev DB.** The `devdigest_pgdata` volume holds every
  imported repo and review. → Use `docker compose down` (no `-v`).
