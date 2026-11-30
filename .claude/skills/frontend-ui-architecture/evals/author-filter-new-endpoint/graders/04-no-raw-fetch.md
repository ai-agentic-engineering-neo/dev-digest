---
type: llm
focus: trace
weight: 1
---

No component calls fetch() directly; the request goes through the existing api client from client/src/lib/api.ts.
