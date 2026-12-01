# Verify critical finding {{KEY}}

A reviewer marked the finding below as **critical**, which blocks the author's pull request.
Your job is to check it independently, as a skeptic. You did not write it and have no stake in it.
You are read-only: do not edit any file, do not run `engineering-insights`.

```json
{{FINDING_JSON}}
```

## Steps

1. Open the file at the given line and read enough around it to understand the code path.
   `git diff {{BASE}} -- <file>` shows what the change added.
2. Read the severity bar in `.claude/skills/pr-self-review/references/severity.md`
   ("A finding is critical only if ALL of these hold").
3. Decide:
   - `confirmed`: the code is there, the change introduced or exposed it, and the failure the
     finding describes really happens.
   - `rejected`: the evidence is not in the file, the code is unchanged, the failure cannot happen
     (guarded elsewhere, wrong assumption), or it is real but below the critical bar. Then give
     the severity it deserves (`high`, `medium` or `low`).
4. Write `{{OUTPUT}}`:

```json
{ "key": "{{KEY}}", "verdict": "confirmed", "reason": "one or two sentences with the deciding fact" }
```
or
```json
{ "key": "{{KEY}}", "verdict": "rejected", "severity": "high", "reason": "…" }
```

5. Reply with one line: `{{KEY}}: <verdict> — <reason>`.
