# Workflow retro ledger

One row per pipeline run, appended by the `workflow-retro` skill
(`.claude/skills/workflow-retro/`). Tokens are fresh input + cache write +
cache read + output, for the main session and every subagent (deep mode).

| Date | Feature | Session | Tokens | Cache read | Cost | Duration | Agents (peak concurrency) | Top-3 actions |
|---|---|---|---|---|---|---|---|---|
