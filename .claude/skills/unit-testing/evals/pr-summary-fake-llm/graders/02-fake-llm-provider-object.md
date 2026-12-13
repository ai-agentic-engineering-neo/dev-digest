---
type: regex
target: files
match: contains
pattern: '(implements|:)\s*LLMProvider\b'
weight: 1
---

The test builds its own object typed as LLMProvider and passes it to summarizePr.
