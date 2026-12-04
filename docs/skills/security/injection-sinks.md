---
name: injection-sinks
description: Flag the diff when untrusted input such as request params, body, headers, PR text or file content reaches SQL, a shell, eval, a file path or an outbound URL without validation.
type: security
---

## What to check
Trace each untrusted source in the diff (`req.params/query/body/headers`, webhook payloads, PR titles/bodies, repo file contents, LLM output) to these sinks:
- **SQL**: string-built queries, `sql.raw`, template literals inside `.execute()`.
- **Shell**: `exec`, `execSync`, `spawn` with `shell: true`, or user text as a command or argument without `--`.
- **Code**: `eval`, `new Function`, `vm.run*`, dynamic `import()` of a user path.
- **File system**: user text in `path.join`/`fs.*` without normalising and checking it stays under a base dir.
- **SSRF**: user-controlled URLs passed to `fetch`/`axios` without an allowlist (watch `169.254.169.254`, `localhost`).

## How to decide
- Report only when you can name the source, the sink and the path between them in the diff.
- Validation counts only if it constrains the value for that sink (a Zod `.uuid()` protects SQL; `.string()` does not).

## Example
```ts
// Bad
execSync(`git log ${req.query.branch}`);
// Good
execFileSync('git', ['log', '--', z.string().regex(/^[\w./-]+$/).parse(req.query.branch)]);
```

## Severity
- **CRITICAL**: a reachable source→sink path with no effective validation.
- **WARNING**: validation exists but is bypassable (denylist, prefix check, missing normalisation).
- **SUGGESTION**: a safe but fragile pattern likely to become a sink later.

## Do not flag
- Parameterised queries / Drizzle query builders with bound values.
- Constant commands and paths with no untrusted input.
