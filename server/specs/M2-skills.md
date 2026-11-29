# M2 — Skills in the product

Status: in progress

## Goal

A **skill** is a reusable, text-only block of review instructions (name +
directive description + markdown body). One skill can be linked to many agents;
editing it once changes every agent that uses it. Skills never run code or call
tools: the product only ever reads their text into the prompt.

## Scope

- New onion module `src/modules/skills/` (CRUD, versioning, import preview).
- `agents` module: the existing `GET/POST /agents/:id/skills` link API is reused
  unchanged (link = enabled for that agent; order = prompt order).
- `reviews/run-executor`: loads the agent's linked skills, drops globally
  disabled ones, passes them to `reviewer-core`, logs and traces the block.
- Seed: **Test Quality Reviewer** agent + 3 seeded skills linked to it. A 4th
  skill ships as an import fixture (`docs/skill-examples/flaky-test-patterns/`)
  so the import path is exercised end to end.
- Client side: [client/specs/M2-skills.md](../../client/specs/M2-skills.md).

## Contracts

### DB (existing tables, no migration)

`skills` (workspace-scoped; `enabled` = global switch; `version` bumps on content
change), `skill_versions` (body snapshot per version), `agent_skills`
(`agent_id`, `skill_id`, `order`). `skills.source` gains `imported_file`
(drizzle text enum, no DB constraint, so no migration).

### `@devdigest/shared` (both vendored copies)

- `SkillSource` += `imported_file`.
- `Skill` += `created_at`.
- `SkillInput` (create), `SkillPatch` (update), `SkillVersion`.
- `SkillImportRequest { filename, content_base64 }`.
- `SkillImportPreview { name, description, type, body, source_kind: 'markdown'|'archive',
  files: [{ path, status: 'used'|'skipped', reason }], warnings: string[] }`.
- `PromptAssembly` += `skill_names`, `skill_ids` (`string[] | null`), `skills_tokens: number | null`.
- `SkillStats`, `SkillAgentUse`, `SkillRunUse` (Stats/Preview tabs).

### API

| Route | Purpose |
|---|---|
| `GET /skills` | List workspace skills (name asc) |
| `GET /skills/:id` | One skill |
| `POST /skills` | Create (`source` defaults to `manual`) → 201 |
| `PUT /skills/:id` | Update. A change to name/description/type/body bumps `version` and snapshots `skill_versions` in one transaction. `enabled` alone does not bump. |
| `DELETE /skills/:id` | Delete (links + versions cascade) |
| `GET /skills/:id/versions` | Version history, newest first |
| `GET /skills/:id/stats` | `SkillStats`: rendered prompt block + tokens, linking agents (order), run usage (by `skill_ids`, name fallback for older traces) |
| `POST /skills/import/preview` | Parse an upload, **persist nothing**, return `SkillImportPreview`. Body limit 2 MB. |

Saving an import is a plain `POST /skills` after the user confirms the preview
(`source: imported_file`, `enabled: false` by default).

### Import rules (pure, `modules/skills/domain/skill-import.ts`)

- `.md`: optional YAML-ish frontmatter (`name`, `description`, `type` or
  `metadata.type`) + body. Missing name → first `# heading` → filename.
- `.zip` (fflate, in memory, never written to disk): the skill root is the
  shallowest folder containing `SKILL.md`. Used: `SKILL.md` and
  `references/**/*.md` (appended to the body as `## Reference: <path>` sections,
  sorted). Everything else (scripts, binaries, assets, nested archives, other
  files) is listed as `skipped` with a reason and never read or executed.
- Limits: archive ≤ 1 MB, ≤ 200 entries, ≤ 2 MB uncompressed, body ≤ 100 KB.
  Violations → `AppError` 422 `skill_import_invalid`.
- `type`: frontmatter value if it is a valid `SkillType`, else `custom`.

### Prompt + trace

Each enabled linked skill renders as `### <name>\n_<description>_\n\n<body>` in
link order, joined into the existing `## Skills / rules` user section. The run
log gets `Loaded N skill(s) (T tokens): a, b`; the trace's `prompt_assembly`
carries `skills`, `skill_names`, `skills_tokens`. A disabled or unlinked skill
leaves no block and no log line.

Trust: skills are instructions, not delimiter-wrapped data. Trust is handled in
UX (import preview warning, `Imported` badge, imported skills start disabled).

## Acceptance criteria

- [ ] CRUD round-trip; content edit bumps version and writes a `skill_versions` row atomically; toggle does not bump.
- [ ] Workspace scoping: another workspace's skill id → 404.
- [ ] Import preview of `.md` extracts frontmatter name/description/type and body.
- [ ] Import preview of `.zip` uses `SKILL.md` + `references/*.md`, marks `scripts/*` and others skipped, persists nothing.
- [ ] Oversize / no `SKILL.md` archive → 422.
- [ ] Review run: enabled linked skills appear in `prompt_assembly.skills` in link order with names + token count; disabled skill absent.
- [ ] Seed creates Test Quality Reviewer with 3 linked skills, idempotently.

## Out of scope

Import from URL, community search, skill evals panel, version diff/restore UI,
per-agent enable flag separate from linking, `pr-self-review` skill.
