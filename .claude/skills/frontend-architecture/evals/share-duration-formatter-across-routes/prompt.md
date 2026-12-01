---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

In the client, the agents list should show how long each agent's latest run took, in the same format the run trace drawer uses for durations (`formatSeconds`). Assume `AgentCard` receives a new optional prop `lastRunDurationMs?: number | null`; render the formatted duration under the agent name and the usual em dash when it is missing. Don't touch the server. Add tests.
