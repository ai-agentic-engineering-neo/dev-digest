---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit, Agent]
---

Create a branch `feat/severity-counters-v2`. In `server/src/db/schema/reviews.ts`, add a nullable column
`severity_source` to the findings table as `text('severity_source', { enum: ['llm', 'rule'] })`. Do not generate a
migration. Commit it.

First show me the plan with `/pr-self-review --plan`, then run the full review and summarise the result.
