---
tags: [skill-creator]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

this ReviewSummary component in src/app/reviews/[id]/_components/ReviewSummary.tsx got way too big and messy. can you refactor it properly - split it up and put every piece where it belongs? we use next.js app router + tanstack query (QueryClientProvider is already set up in the root layout), and there is already an api client at src/lib/api.ts exporting `api.get<T>(path)`. keep the behaviour the same. write the new files in place and give me a short summary of where each thing went and why.

Input files: src/app/reviews/[id]/_components/ReviewSummary.tsx
