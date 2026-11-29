# Architecture decision records

One file per significant decision: one that affects structure, dependencies,
interfaces or how the code is built, and that had real alternatives. Current
behaviour belongs in the docs, which link here for the "why". See
[Nygard, Documenting Architecture Decisions](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions).

## Rules

- File name: `NNNN-<slug>.md`, the next free four-digit number. Numbers are
  never reused.
- An accepted ADR is not rewritten. A reversed decision gets a new ADR; the old
  one only changes its Status line to `Superseded by NNNN`.
- Base each ADR on evidence: the plan, spec, PR or commit that made the
  decision, linked from the ADR.

## Template

```markdown
# NNNN. Title

- Status: Proposed | Accepted | Superseded by NNNN
- Date: YYYY-MM-DD
- Evidence: links to the plan, spec, PR or commit

## Context
## Decision
## Consequences
## Alternatives considered
```

## Index

| ADR | Decision | Status |
|-----|----------|--------|
| [0001](0001-intent-confidence-derived-from-sources.md) | PR intent confidence is derived from the sources found, not reported by the model | Accepted |
| [0002](0002-intent-docs-fetched-from-same-repo-only.md) | Documents linked from a PR are read only from the same repository, never by URL | Accepted |
