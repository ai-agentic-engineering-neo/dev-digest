---
tags: [skill-creator]
max_turns: 50
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add GET /repos/:id/stats to the server. It returns, for one repo in the current workspace, the number of open PRs, the number of reviewed PRs and the total number of findings across the latest review of each PR. The client side is not needed.
