# Formats

## Finding (what reviewer subagents return)

```json
{
  "skill": "onion-architecture",
  "severity": "critical",
  "rule": "routes.ts must not import drizzle-orm",
  "file": "server/src/modules/reviews/routes.ts",
  "line": 12,
  "evidence": "import { eq } from 'drizzle-orm';",
  "fix": "Move the query into reviews/repository.ts and call it from service.ts",
  "pre_existing": false
}
```

- `severity`: `critical` | `major` | `minor`.
- `rule`: the written rule (quote or short paraphrase with the skill section). Required for critical.
- `evidence`: verbatim added line(s). Required for critical.
- `line`: line number in the new file; `null` for file-level findings.
- `fix`: smallest concrete change.

## `.claude/pr-self-review/llm-findings.json`

```json
{
  "skills_run": ["onion-architecture", "security"],
  "skills_skipped": [{"skill": "react-best-practices", "reason": "no UI files in diff"}],
  "findings": [ ]
}
```

## `.claude/pr-self-review/last-report.json` (written by `finalize.sh` only)

`generated_at`, `fingerprint` (hash of the working tree the report is valid for), `meta` (base/head), `skills_run`, `skills_skipped`, `counts`, `verdict` (`PASS`|`BLOCKED`), `overridden`, `override_reason`, `findings[]` (static + check + LLM, sorted by severity).

Other files in the folder: `files.tsv` (status/area/path), `changes.patch`, `static-findings.jsonl`, `checks.jsonl`, `meta.json`.
