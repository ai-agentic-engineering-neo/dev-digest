---
type: llm
focus: trace
weight: 1
---

The review flags the raw `fetch` in `FindingFilter` and the API data copied into `useState`/`useEffect`, and says to use a TanStack Query hook in `lib/hooks/<domain>.ts` built on `apiFetch`
