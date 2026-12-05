# Development plans

One file per change, `<slug>.md` (the feature in kebab case, for example
`m3-cost-badge.md`). The `planner` agent (`.claude/agents/planner.md`) writes
the plan together with the feature specs in each package's `specs/`. The
`implementer` agent (`.claude/agents/implementer.md`) builds from it and does
not edit it; the `plan-verifier` agent checks the finished code against this
file item by item.

A plan says how the work is split into steps, which project skills each step
applies, and which command proves each step done. What is built and how we
know it works is in the specs the plan links to. A plan for repo tooling
(agents, hooks) has no specs and is executed by the main session, because the
implementer may not write `.claude/`.

Flow: request → (`brainstorm`, pick an option) → `planner` → review the plan
→ (`test-writer`, tdd) → `implementer` → `plan-verifier` →
`architecture-reviewer` and `security-reviewer` → `doc-writer` → `/pr-self-review` → PR. The agents are described in
[`.claude/agents/README.md`](../../.claude/agents/README.md).
