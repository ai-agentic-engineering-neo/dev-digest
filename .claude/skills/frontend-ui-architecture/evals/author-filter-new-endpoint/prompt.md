---
tags: [skill-creator]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

На сторінці списку PR (client/src/app/repos/[repoId]/pulls) треба додати фільтр за автором PR — дропдаун з авторами. Бекенд уже віддає GET /repos/:repoId/contributors → [{ login: string, avatar_url: string, pr_count: number }]. Вибраний автор має зберігатися при перезавантаженні сторінки. Зроби це.
