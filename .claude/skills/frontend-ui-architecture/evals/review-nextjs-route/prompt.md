---
tags: [skill-creator]
max_turns: 25
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

before I merge this, can you review how the /projects/[id] and /dashboard parts of our Next.js 15 app router code are structured? I mostly care about architecture / where things live, not styling. don't change any files, just write your review to review.md with concrete findings and what to do about each.

Input files: src/app/projects/[id]/page.tsx, src/app/projects/[id]/actions.ts, src/app/projects/[id]/_components/ProjectHeader.tsx, src/app/projects/layout.tsx, src/app/dashboard/page.tsx, src/app/dashboard/_components/StatCard/StatCard.tsx, src/app/dashboard/_components/StatCard/helpers.ts, src/app/api/projects/route.ts, src/lib/hooks/index.ts, src/lib/hooks/members.ts
