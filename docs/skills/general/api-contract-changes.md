---
name: api-contract-changes
description: Flag the diff when it changes an API response, request schema, shared contract or DB column in a way existing clients or stored data will break on.
type: rubric
---

## What to check
- Removed or renamed fields in responses, Zod contracts (`@devdigest/shared`) or route schemas.
- Fields that became required, narrower enums, changed types (`string` → `number`, nullable → non-null).
- Stored jsonb (traces, configs) read with a stricter schema than older rows satisfy — legacy rows will fail to parse.
- DB changes: dropped/renamed columns, `NOT NULL` without a default, edited existing migrations.
- Client and server copies of shared contracts changed in only one place.

## How to decide
- Additive and optional changes are safe; removals and tightenings need a migration path.
- Check both directions: old client → new server, and old stored data → new reader.

## Example
```ts
// Bad: every trace saved before this change now fails to parse
skills_tokens: z.number().int(),
// Good: optional for legacy rows
skills_tokens: z.number().int().nullish(),
```

## Severity
- **CRITICAL**: stored data or a deployed client breaks with no migration.
- **WARNING**: breaking change with a migration but no compatibility window.
- **SUGGESTION**: additive change missing docs or a version note.

## Do not flag
- Internal types not exposed over the API or persisted.
