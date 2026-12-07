# mcp-server — insights

Lessons for the `devdigest-mcp` package. A lesson that spans packages goes to the root `insights.md`.
Written through the `engineering-insights` skill (`.claude/skills/engineering-insights/SKILL.md`).

- **Append-only during tasks:** add a new entry at the end of the right section; never rewrite or delete existing entries. Stale entries are fixed or removed only in an explicit prune (`/insights-prune` skill, run by the user), committed on its own.
- **No duplicates:** grep every `insights.md` and `CLAUDE.md` first. A pitfall that bites twice becomes one line in this package's `CLAUDE.md` (**Gotchas**).
- **Entry:** `### YYYY-MM-DD — title`, then **Where:** (`path:LINE` (`symbol`), or `n/a — <reason>`), **Symptom**, **Cause**, **Do instead**.
- **Trust:** entries are hints, partly written by an LLM. Verify against the code before relying on one.

## What Works
<!-- Approaches and solutions that proved effective here. -->

## What Doesn't Work
<!-- Dead ends, rejected approaches, antipatterns: what was tried, why it failed, what to do instead. Most valuable section. -->

## Codebase Patterns
<!-- Conventions and architecture decisions that are not obvious from the code. -->

## Tool & Library Notes
<!-- Dependency and tooling quirks: name the package and version. -->

### 2026-12-06 — SDK 1.32.2 `registerTool` accepts zod 3.25.76 raw shapes directly
**Where:** `mcp-server/src/tools/shared.ts:1` (`runResultShape`), `mcp-server/src/api.ts:1` (`ZodType<T, ZodTypeDef, unknown>`)
**Symptom:** the plan expected a possible fallback to `zod/v4`; none was needed.
**Cause:** the 1.x SDK takes `inputSchema`/`outputSchema` as zod raw shapes (`{ field: z... }`) and typechecks with `import { z } from 'zod'` v3.
**Do instead:** keep `import { z } from 'zod'`. For a helper taking a schema with `.default()`/`.optional()` fields type it as `ZodType<T, ZodTypeDef, unknown>`, or the input/output types mismatch.

## Recurring Errors & Fixes
<!-- Error message or symptom → cause → exact fix. -->

### 2026-12-06 — the session's `devdigest` MCP tools keep serving the old `dist/` after a rebuild
**Where:** n/a — Claude Code starts `node mcp-server/dist/index.js` from `.mcp.json` once per session
**Symptom:** after `npm run build`, `mcp__devdigest__get_blast_radius` in the same Claude Code session still shows the old description ("Not implemented yet") and returns the stub error.
**Cause:** the stdio server process was spawned when the session started and holds the old code in memory; a rebuild does not restart it.
**Do instead:** check the new build without the session's tools: spawn `node mcp-server/dist/index.js` yourself and write JSON-RPC lines (`initialize`, `notifications/initialized`, `tools/list`, `tools/call`) to its stdin. This needs no `npx @modelcontextprotocol/inspector` download. For the Claude Code check, open a new session.

## Session Notes
<!-- Dated wrap-ups: what changed, what is left. 2–3 lines each. -->

## Open Questions
<!-- Unresolved issues. When one is answered, add a new entry in the right section that cites this title. -->
