# Development plans

One file per change, `<slug>.md` (the feature in kebab case, for example
`m3-cost-badge.md`). The `implementation-planner` agent
(`.claude/agents/implementation-planner.md`) writes the plan from the approved
feature specs that the `spec-creator` agent (`.claude/agents/spec-creator.md`)
writes in each package's `specs/`; it never writes specs itself. The
`implementer` agent (`.claude/agents/implementer.md`) builds from it and does
not edit it; the `plan-verifier` agent checks the finished code against this
file item by item.

A plan says how the work is split into steps, which project skills each step
applies, and which command proves each step done. What is built and how we
know it works is in the specs the plan links to. A plan for repo tooling
(agents, hooks) has no specs and is executed by the main session, because the
implementer may not write `.claude/`.

Flow: request → (`brainstorm`, pick an option) → `spec-creator` → approve the
spec → `implementation-planner` (requirements review, multi-agent or
single-agent) → review the plan → `/run-plan docs/plans/<slug>.md` in a new
session: (`test-writer`, tdd) → `implementer` per package lane →
`plan-verifier` → fixes → (`architecture-reviewer` and `security-reviewer`,
when the change adds a module, contract, table or LLM call, or reads
untrusted input) → `doc-writer` → `/pr-self-review` → PR. The order and the
hand-offs are in the [`run-plan`](../../.claude/skills/run-plan/SKILL.md)
skill. The agents are described in
[`.claude/agents/README.md`](../../.claude/agents/README.md).
