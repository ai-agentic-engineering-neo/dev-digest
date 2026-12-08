---
# Every expect(...) is directly preceded by a comment stating the expected behaviour (consecutive expects under one comment count as one group).
type: regex
target: {source: file, path: repo-stars.test.ts}
match: not_contains
flags: m
weight: 1
---

^(?![ \t]*(?://|/?\*|\)|\.|(?:await\s+)?expect\b))[^\n]*\S[^\n]*\n(?:[ \t]*\n)*[ \t]*(?:await\s+)?expect(?:\.\w+)?\(
