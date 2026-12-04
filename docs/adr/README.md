# Architecture Decision Records

Short records of significant decisions: why the code is the way it is. Format follows
[Michael Nygard's ADR](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions).

## Rules
- One decision per file: `NNNN-<kebab-title>.md`, numbered sequentially, numbers never reused.
- An accepted ADR is immutable. To change a decision, write a new ADR that supersedes it and
  change only the old one's `Status` line to `superseded by NNNN`.
- 1–2 pages, full sentences. Record decisions that were made, not wishes.

## Template

```markdown
# NNNN. <Short noun phrase>

Status: proposed | accepted | deprecated | superseded by NNNN
Date: YYYY-MM-DD

## Context
The forces at play — technical, product, constraints. Neutral, no decision yet.

## Decision
We will …

## Consequences
What becomes easier and what becomes harder — including the negative ones.
```

## Index

| # | Title | Status |
|---|---|---|
| — | none yet | — |
