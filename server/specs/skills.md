# Skills (M2) — server

A skill is configuration text only (name, description, type, markdown body). No executable code.

## Data
- `skills`, `skill_versions` (existing). `source` gains `imported_file`.
- `agent_skills.enabled boolean not null default true` (new).

## API
- `GET /skills`, `GET /skills/:id`, `POST /skills`, `PUT /skills/:id`, `DELETE /skills/:id` — workspace-scoped.
- Limits: name 1–100, description 1–1000, body 1–50 000, `source` ∈ {manual, imported_file} on create.
- A `body` change bumps `version` and adds a `skill_versions` row (v1 is written on create).
- `POST /agents/:id/skills` takes `{ skills: [{ skill_id, enabled }] }`; array order = prompt order.
  Unknown or foreign `skill_id` (or a duplicate) → 422, nothing changes. The write is transactional.
- `GET /agents/:id/skills` returns `enabled` per link; the agent list carries `skill_count`
  (links enabled on the agent AND globally).

## Review run
A skill reaches the prompt only if enabled globally AND on the link. Each is rendered as
`### <name>\n<body>`. The trace records `stats.skills_tokens`; the log says
`skills: N attached, T tokens`.

## Out of scope
Import by URL / community, agent version bump on skill changes, wrapping skills as untrusted.
