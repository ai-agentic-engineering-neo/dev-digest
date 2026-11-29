---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

In the DevDigest server (server/), add an endpoint `GET /pulls/:id/files-summary` that returns, for one pull request, the number of changed files and the total additions/deletions grouped by file extension (e.g. `{ prId, totalFiles, byExtension: [{ ext: ".ts", files: 3, additions: 40, deletions: 12 }] }`). Data comes from the `pr_files` table that `GET /pulls/:id` already fills. Scope it to the caller's workspace like the other pulls routes, and add tests.
