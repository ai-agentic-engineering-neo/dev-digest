---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

A teammate opened a PR adding "archive agent" to the server. Review the patch for architecture/layering problems (we follow onion architecture on the backend) and write the review to review.md: each finding with file:line, what's wrong, and where the code should go instead. Don't apply the patch.

Input files: archive-agent.patch
