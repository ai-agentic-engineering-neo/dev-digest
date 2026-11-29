---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

When a repo is deleted via `DELETE /repos/:id`, its local clone under the clone dir stays on disk forever. Add a background job (kind `repo.prune-clone`) that deletes the clone directory, enqueue it from the delete flow, and register its handler. Follow the existing job conventions in server/.
