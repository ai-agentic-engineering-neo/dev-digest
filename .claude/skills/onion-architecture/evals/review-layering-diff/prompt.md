---
tags: [skill-creator]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

Review this proposed change to server/src/modules/agents/service.ts (do not apply it):

```ts
import { eq } from "drizzle-orm";
import * as t from "../../db/schema.js";
import type { AgentRow } from "../../db/rows.js";
import type { Container } from "../../platform/container.js";

export class AgentsService {
  constructor(private container: Container) {}

  async listEnabled(workspaceId: string): Promise<AgentRow[]> {
    return this.container.db.select().from(t.agents).where(eq(t.agents.workspaceId, workspaceId));
  }
}
```

and the route that uses it:

```ts
app.get("/agents/enabled", async (req) => {
  const { workspaceId } = await getContext(app.container, req);
  return new AgentsService(app.container).listEnabled(workspaceId);
});
```
