---
type: llm
focus: trace
weight: 1
---

Assertions check the parsed result (the findings array, bySeverity counts, generatedAt). PASS even if a test checks that the prompt contains the input diff with toContain — that is allowed. FAIL only if a test compares the whole prompt exactly (toBe / toEqual / toStrictEqual / toHaveBeenCalledWith on the full prompt string) or asserts on free-form wording the LLM would generate.
