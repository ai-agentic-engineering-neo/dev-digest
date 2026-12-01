# M2 — Skills (server)

**Status:** implemented, not merged · branch `refactor/onion-architecture` · client side: `client/specs/m2-skills.md`

## Goal
A skill is a named markdown instruction (text only, never executed). It is linked to agents and inserted,
in order, into the review prompt. A skill reaches a prompt only when it is **linked to the agent AND
globally enabled**.

## Scope
In: `skills` module (CRUD, versions, restore, stats, token count, `.md` / `.zip` import), ownership check
when linking, `Agent.skill_count`, skills in the review run + trace, two new seeded agents.
Out: import by URL / community catalogue, evals, attributing a finding to one skill, any change in `reviewer-core`.

## Design

### Data (done: migration `0011`)
`skill_versions.note`; table `agent_run_skills (run_id, skill_id, version, order)` = the snapshot of the
skills that were in a run's prompt; `skills.source` gains `imported_file`.

### Contracts (done, both copies)
`contracts/knowledge.ts`: `SkillListItem`, `SkillVersion`, `SkillStats`, `CreateSkillInput`,
`UpdateSkillInput`, `SkillImportPreviewInput`, `SkillImportPreview`, `SkillImportInput`,
`CountTokensInput`, `CountTokensResult`, `Agent.skill_count`.
`contracts/trace.ts`: `PromptAssembly.skills_tokens`.

Limits: name 1–80 (trimmed), description ≤ 500, body 1–32 000 characters, note ≤ 200.

### Routes
| Method | Path | Request → response |
|---|---|---|
| GET | `/skills` | `SkillListItem[]` |
| GET | `/skills/:id` | `Skill` |
| POST | `/skills` | `CreateSkillInput` → 201 `Skill`; v1 + snapshot, note «Initial version», source `manual` |
| PUT | `/skills/:id` | `UpdateSkillInput` → `Skill`; only a changed `body` bumps the version and snapshots it with `note` (empty → «Edited») |
| DELETE | `/skills/:id` | `{ ok: true }`; links cascade |
| GET | `/skills/:id/versions` | `SkillVersion[]`, newest first |
| POST | `/skills/:id/versions/:version/restore` | `Skill`; new version with the body of vN, note «Restored from vN» |
| GET | `/skills/:id/stats` | `SkillStats` (last 30 days) |
| POST | `/skills/count-tokens` | `CountTokensInput` → `CountTokensResult`; same tokenizer as the trace |
| POST | `/skills/import/preview` | `SkillImportPreviewInput` → `SkillImportPreview`; saves nothing; route `bodyLimit` 3 MB |
| POST | `/skills/import` | `SkillImportInput` → 201 `Skill`; source `imported_file`, note «Imported from <filename>» |

Agents: `GET /agents` (and `GET /agents/:id`) return `skill_count` = number of linked skills.
`POST /agents/:id/skills` keeps its format and rejects a skill outside the workspace with 404 `skill_not_found`.

Errors: `skill_not_found` 404 (also an unknown version), `skill_name_taken` 409 (name unique per workspace),
`skill_import_invalid`, `skill_import_no_markdown`, `skill_import_too_large` 400.

### Import rules
- `.md`: frontmatter `name` / `description` / `type` + body. Missing name → derived from the file name;
  unknown or missing type → `custom` + a warning.
- `.zip`: take `SKILL.md` (archive root or the only top-level folder), else the only `.md`. Nothing else is
  decompressed; other entries are listed in `ignored_files` as `executable` (anything under `scripts/`,
  shell / Python / JS / TS files, binaries) or `unsupported`.
- Limits: archive ≤ 2 MB, ≤ 200 entries, the markdown file ≤ 256 KB. Nothing is written to disk.

### Prompt and trace
Each skill is one block `### <name> (<type>)\n> <description>\n\n<body>`, passed as `skills` to
`reviewPullRequest` in the agent's order. The run stores `prompt_assembly.skills_tokens` (null without
skills) and logs `skills: N blocks · ~T tokens`. `agent_run_skills` is written for runs that complete
(`done`): failed and cancelled runs do not count.

### Stats («honest minimum», last 30 days)
- `used_by`: agents the skill is linked to now.
- `pull_rate`: of the `done` runs of those agents, the fraction that had the skill in the prompt (0..1; null without runs).
- `findings_30d`, `findings_by_category`: findings of the `done` runs that had the skill (joined through `reviews.run_id`, `kind='review'`).
- `accept_rate`: accepted / (accepted + dismissed) over those findings; null when none was decided.
- `used_by_count`, `pull_rate`, `accept_rate` in the list use the same definitions.

## Acceptance
- Unit: markdown / zip parser (frontmatter, no `SKILL.md`, scripts ignored, limits and zip bomb), prompt
  block format, the executor passes only linked + enabled skills in order and writes `agent_run_skills`.
- Integration: CRUD, versions + note + restore, workspace isolation, ownership check on linking, `skill_count`, stats.
- `pnpm typecheck`, tests, `pnpm arch:check` (the known-violations baseline does not grow).
