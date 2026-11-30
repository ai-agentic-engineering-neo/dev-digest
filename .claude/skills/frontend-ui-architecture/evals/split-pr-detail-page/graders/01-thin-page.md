---
type: llm
focus: trace
weight: 1
---

After the change, pulls/[number]/page.tsx only reads route params and renders a view component (roughly under 30 lines, with no hooks other than reading params).
