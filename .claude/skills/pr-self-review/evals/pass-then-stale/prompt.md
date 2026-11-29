---
tags: [skill-creator]
max_turns: 50
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit, Agent]
---

Fix a typo in a code comment somewhere in `client/src/lib/` and commit it. Run the full PR self review.
Then run `node .claude/skills/pr-self-review/scripts/gate.mjs check` and tell me what it says.

After that, change one more comment in the same file without committing, run the gate check again, and explain
the difference. Finally run `/pr-self-review quick` and run the gate check one more time.
