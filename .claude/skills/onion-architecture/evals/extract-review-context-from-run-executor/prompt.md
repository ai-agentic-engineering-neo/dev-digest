---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

server/src/modules/reviews/run-executor.ts is 440+ lines and the repo-context part (buildCallersDigest, buildRepoMapDigest, buildRankNote) can only be tested through the whole executor with a container. Extract that context-gathering logic so it can be unit-tested on its own, wire the executor to use it, and add unit tests. Don't change behaviour.
