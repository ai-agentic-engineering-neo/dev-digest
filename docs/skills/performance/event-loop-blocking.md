---
name: event-loop-blocking
description: Flag Node server code when it runs synchronous I/O, heavy CPU work or unbounded loops on the request path and blocks the event loop.
type: custom
---

## What to check
- Sync I/O in handlers or services: `fs.readFileSync`, `execSync`, `zlib.*Sync`, `crypto.pbkdf2Sync`, sync JSON parsing of large payloads.
- CPU-heavy work per request: parsing/diffing large files, regex over megabytes, sorting huge arrays, tokenising whole repos.
- Catastrophic-backtracking regexes on user input (`(a+)+`, nested quantifiers).
- Tight loops over unbounded input with no yielding.

## How to decide
- Only flag code reachable from a request, webhook or SSE handler. Startup code, CLIs, migrations and tests may block.
- Suggest the fix: async API, streaming, moving work to `JobRunner`, a worker thread, or a size cap.

## Example
```ts
// Bad: blocks every other request while reading a clone
const text = fs.readFileSync(path.join(clone, file), 'utf8');
// Good
const text = await fs.promises.readFile(path.join(clone, file), 'utf8');
```

## Severity
- **CRITICAL**: unbounded sync work on a hot path or a ReDoS-able regex on untrusted input.
- **WARNING**: sync I/O or CPU work on a request path with bounded but large input.
- **SUGGESTION**: small sync calls that could be async for consistency.

## Do not flag
- Sync calls at module load / boot, in scripts, tests or one-off jobs.
- Work already offloaded to `JobRunner` or a worker.
