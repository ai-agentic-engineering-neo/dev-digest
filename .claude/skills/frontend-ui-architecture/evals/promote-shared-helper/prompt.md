---
tags: [skill-creator]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Привіт. У нас Next.js App Router. Компонент AgentStats (src/app/agents/[id]/_components/AgentStats) має показувати avg duration у тому ж форматі, що й RunRow на сторінці /runs (там є formatDuration у RunRow/helpers.ts), а ще показувати "retried runs" поруч із лімітом MAX_RETRIES, який зараз лежить у RunRow/constants.ts. Я думав просто імпортувати їх з RunRow або закинути в src/utils.ts — як правильніше? Зроби, будь ласка, зміни у файлах і коротко поясни, куди що поклав і чому.

Input files: src/app/runs/_components/RunRow/RunRow.tsx, src/app/runs/_components/RunRow/helpers.ts, src/app/runs/_components/RunRow/constants.ts, src/app/runs/_components/RunRow/index.ts, src/app/agents/[id]/_components/AgentStats/AgentStats.tsx, src/app/agents/[id]/_components/AgentStats/index.ts, src/utils.ts, src/lib/types.ts
