---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We're moving server modules to the onion layout. Migrate `server/src/modules/workspace` (currently a single routes.ts that queries the DB directly) to the new structure. No behaviour change: same route, same response.
