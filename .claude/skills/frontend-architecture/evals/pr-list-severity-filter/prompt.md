---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

On the PR list page (client, `/repos/[repoId]/pulls`) add a severity filter above the table: one chip per severity level (critical, warning, suggestion). Picking a chip shows only PRs that have at least one finding of that severity; picking it again clears the filter. The PR list data already carries per-PR finding counts. Add tests.
