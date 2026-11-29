---
tags: [skill-creator]
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add a new screen at /repos/[repoId]/insights in the client that shows the top 5 files with the most findings for the repo. The backend will expose GET /repos/:id/insights returning an array of { path: string, findings: number } (I'll add the endpoint and the contract myself). Build the client side.
