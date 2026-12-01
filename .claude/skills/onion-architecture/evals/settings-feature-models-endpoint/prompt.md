---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

server/src/modules/settings/feature-models.ts has `resolveFeatureModel` but nothing in the API exposes it. Add `GET /settings/feature-models` that returns, for every feature key in the defaults, the resolved provider+model for the caller's workspace (override if set, else default). Keep it consistent with how the rest of the settings module works and add a test.
