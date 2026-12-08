---
# The fake LLM is typed against the LLMProvider interface (a class implementing it or an object annotated with it).
type: regex
target: {source: file, path: review-summary.test.ts}
match: contains
weight: 1
---

implements\s+LLMProvider\b|:\s*LLMProvider\b|LLMProvider\s*&
