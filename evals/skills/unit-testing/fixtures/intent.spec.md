# Spec: intent classification

`classifyIntent(llm, text)` asks the model to classify a user message.

- AC-1: The model replies with JSON `{"intent": "<name>", "confidence": <0..1>}`; return that object.
- AC-2: If the reply is not valid JSON or lacks `intent`, throw `InvalidLlmOutputError`.
- AC-3: If the provider call fails, throw `LlmUnavailableError` (the original error is its `cause`).
