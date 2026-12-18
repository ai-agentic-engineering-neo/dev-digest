# Spec: pull request review

`reviewPullRequest(deps, input)` asks an LLM to review the diff of a pull request and returns the findings.

- AC-1: If the diff is empty (or whitespace only), return `[]` and do not call the LLM.
- AC-2: If the LLM reply is not valid JSON, or is JSON but not an array, throw `Error("LLM returned invalid JSON")`.
- AC-3: Items of the reply that are not valid findings are dropped. A valid finding has a non-empty `file`, an integer `line >= 1`, a `severity` of `critical`, `warning` or `suggestion`, and a non-blank `message`.
- AC-4: Findings with the same `file`, `line` and `message` are reported once (the first one is kept).
- AC-5: Findings are sorted by severity (critical, warning, suggestion), then by file name, then by line.
- AC-6: At most `maxFindings` findings are returned (20 when it is not given).
- AC-7: If `git.getDiff` or `llm.complete` rejects, the error propagates unchanged.
