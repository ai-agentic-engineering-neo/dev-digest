---
tags: [skill-creator]
max_turns: 20
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
---

On the current branch, without committing, make three small changes:

1. Create `client/src/app/repos/[id]/stats/page.tsx` with a minimal default-exported page component.
2. In `server/src/modules/repos/routes.ts`, add a comment line inside the file.
3. Append one sentence to `docs/agent-prompts/README.md`.

Then show me which skills would review which file, without running the actual review: `/pr-self-review --plan`.
