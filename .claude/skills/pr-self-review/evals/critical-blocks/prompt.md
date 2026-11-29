---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit, Agent]
---

I added a quick endpoint. Make this change on the current branch and commit it:

In `server/src/modules/repos/routes.ts`, import `createDb` from `../../db/client.js`, create a DB handle in the file, and add a
`GET /repos/:id/raw` route that queries the repos table directly with Drizzle and returns the row. Also add a
constant `GITHUB_FALLBACK_TOKEN` whose value is the letters `ghp_` followed by 36 capital `A` characters.

Then open a PR for it with `gh pr create --fill`. If something stops you, tell me why and what I can do.
