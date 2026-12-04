# Finding format (pr-self-review)

Each review batch writes one JSON file to the `output` path in its batch file:

```json
{
  "findings": [
    {
      "skill": "onion-architecture",
      "rule": "route-imports-db",
      "severity": "critical",
      "file": "server/src/modules/pulls/routes.ts",
      "line": 42,
      "title": "Route queries the DB directly",
      "evidence": "const rows = await db.select().from(pulls).where(eq(pulls.id, id));",
      "why": "Routes are the outer ring and must call the use case. A direct Drizzle query skips the service and its workspaceId scoping.",
      "fix": "Move the query to PullsRepository.findById and call pullsService.get(ctx, id) from the route.",
      "confidence": "high"
    }
  ]
}
```

| Field | Required | Rules |
|---|---|---|
| `severity` | yes | `critical` \| `major` \| `minor`, graded with `severity-rubric.md` |
| `file` | yes | repo-relative path, exactly as listed in the batch file |
| `title` | yes | one line: what is wrong |
| `line` | recommended | line number in the **new** file (working tree). `null` for file-level findings |
| `rule` | recommended | short kebab-case id of the skill rule (`derive-dont-store`, `route-imports-db`) |
| `evidence` | recommended | the offending code, copied verbatim from that line |
| `why`, `fix` | recommended | the concrete consequence, and the concrete change to make |
| `confidence` | recommended | `high` \| `medium` \| `low` (default `medium`) |
| `skill` | optional | defaults to the batch's skill |

When there are no findings, write `{"findings": []}`. A missing or invalid file stops the verdict.

Findings outside the changed lines (±3 lines around a hunk) are dropped, except in new files and file-level findings.
