# Architecture decision records

One file per significant decision: a choice that affects structure,
dependencies, interfaces or how the code is built, and that had real
alternatives. How the system works today belongs in the docs, which link to
the ADR that explains why.

- Name files `NNNN-<slug>.md` with the next free four-digit number, for
  example `0001-onion-architecture.md`. Numbers are never reused.
- An accepted ADR is not rewritten. When a decision is reversed, write a new
  ADR and change only the old one's Status to `Superseded by NNNN`.
- Link the evidence: the spec, plan, PR or commit where the decision was made.
- The `doc-writer` agent (`.claude/agents/doc-writer.md`) writes ADRs from
  this template; anyone may.

## Template

```markdown
# NNNN — <decision in a few words>

- Status: proposed | accepted | superseded by NNNN
- Date: YYYY-MM-DD
- Evidence: <links to spec, plan, PR, commit>

## Context
<the forces at play, neutral: what problem, which constraints>

## Decision
<what we do, in active voice: "We will …">

## Consequences
<what becomes easier, what becomes harder, what we must now keep true>

## Alternatives considered
- <option> — why not
```

## Index

| ADR | Decision | Status |
|-----|----------|--------|
| [0001](0001-intent-confidence-derived-from-sources.md) | PR intent confidence is derived from the sources found, not reported by the model | Accepted |
| [0002](0002-intent-docs-fetched-from-same-repo-only.md) | Documents linked from a PR are read only from the same repository, never by URL | Accepted |
| [0003](0003-eval-scoring-in-code.md) | Eval metrics are computed in code from line overlap, not judged by a model | Accepted |
| [0004](0004-ci-runs-pulled-from-actions-api.md) | CI runs are pulled from the GitHub Actions API, not pushed to a public ingest endpoint | Accepted |
