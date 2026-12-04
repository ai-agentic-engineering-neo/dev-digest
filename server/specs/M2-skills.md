# M2 — Skills (server)

UI side: [`client/specs/M2-skills.md`](../../client/specs/M2-skills.md).
Prompt rendering: [`reviewer-core/specs/M2-skill-blocks.md`](../../reviewer-core/specs/M2-skill-blocks.md).
Skill sources for the lab agent: [`docs/skills/test-quality/`](../../docs/skills/test-quality/README.md).

## Goal
Agents have only a monolithic `system_prompt`. M2 adds **skills**: reusable markdown
instruction blocks (config only, no code, no tools) that a user creates, edits or
imports, and links to any agent in a chosen order. On every review run the server
resolves the agent's enabled skills and passes them to reviewer-core, which renders
them under `## Skills / rules`. The run trace records which skills (and versions)
reached the prompt and what they cost in tokens.

## Scope / Non-goals
**In scope**
- Module `src/modules/skills/` (domain / ports / service / repository / routes / index),
  wired like `pulls/` (ports + constructor DI, no new `pnpm lint:arch` violations).
- Archive adapter `src/adapters/archive/` (`fflate.unzipSync`, in memory).
- Agents: `skill_count`, ordered links with a per-link `enabled`, transactional `setSkills`.
- Review run: load skill blocks, pass them to `reviewPullRequest`, record tokens in the trace.
- Seed: agent **Test Quality Reviewer** (prompt mirrored in
  [`docs/agent-prompts/test-quality-reviewer.md`](../../docs/agent-prompts/test-quality-reviewer.md)).

**Non-goals**
- Import from a URL; a community catalog.
- Executing anything from an archive.
- Automatic skill selection from the description.
- Skill **Evals / Stats** and **Run on evals** (M6).
- **pull % / accept %** per skill (M7). The agent **Stats** tab was pulled into M2 later:
  `GET /agents/:id/stats` (module `agent-stats`, contract `AgentStats`). Groundwork: `skills_detail` in each trace already records which
  skills and versions reached a run, so M7 can compute pull % from traces without a
  schema change.

## Data model
- `skills` (existing table): `name`, `description`, `type` (`rubric | convention |
  security | custom`), `source` (`manual | imported_url | imported_file | extracted |
  community`), `body`, `enabled`, `version`. `source` is a text column, so adding
  `imported_file` needs no migration.
- `skill_versions` (existing): body snapshots, one per version.
- `agent_skills` (existing): `(agent_id, skill_id)` PK, `order`. **New:** `enabled
  boolean not null default true` (migration `0012_*`).
- **Two-level enable.** `skills.enabled` is a global switch for every agent;
  `agent_skills.enabled` is the switch for one agent. A skill reaches the prompt only
  when **both** are `true`.
- **Counts are computed**, never stored: `Skill.agent_count` and `Agent.skill_count`
  are `count(*)` over `agent_skills` in the query.
- **Versioning.** A change of `body` bumps `version` and writes a snapshot to
  `skill_versions`. Changes of name / description / type / enabled do not bump it.
  Restore = `PUT` with an old body, which creates a new version (history is never rewritten).
- **Validation** (`contracts/knowledge.ts`): `name` kebab-case
  `^[a-z0-9][a-z0-9-]{1,63}$`, unique per workspace (409 on conflict); `description`
  1–300 chars; `body` 1–20 000 chars.

## API / contract changes
Contracts in `server/src/vendor/shared/contracts/` (mirrored by `./scripts/sync-shared.sh`):
`Skill.agent_count`, `Agent.skill_count`, `AgentSkillLink.enabled` + nested `skill`,
`CreateSkillInput`, `UpdateSkillInput`, `SkillVersionSummary`, `SkillVersion`,
`SkillImportRequest`, `SkillImportPreview`, and in `trace.ts` `PromptAssembly.skills_detail`
(`{id, name, version, tokens}[]`) and `PromptAssembly.skills_tokens`. All new trace
fields are `.nullish()`, so legacy traces still parse.

| Method | Path | Does | New / changed |
|---|---|---|---|
| GET | `/skills` | list skills with `agent_count` | new |
| GET | `/skills/:id` | one skill | new |
| POST | `/skills` | create (also the save step after an import); `source` defaults to `manual` | new |
| PUT | `/skills/:id` | patch, incl. `enabled`; a body change bumps the version | new |
| DELETE | `/skills/:id` | delete; links to agents go by cascade | new |
| GET | `/skills/:id/versions` | version history `{version, created_at}[]` | new |
| GET | `/skills/:id/versions/:version` | the body of one version | new |
| POST | `/skills/import/preview` | parse a `.md` / `.zip`; **persists nothing** | new |
| GET | `/agents`, `/agents/:id` | + `skill_count` | changed |
| GET | `/agents/:id/skills` | ordered links with `enabled` and `skill` | changed |
| POST | `/agents/:id/skills` | replace the whole list `{links: [{skill_id, enabled}]}`; order = position; old body shapes still accepted | changed |
| GET | `/runs/:id/trace` | `prompt_assembly.skills_detail`, `skills_tokens` | changed (data only) |

### Import rules
- `POST /skills/import/preview` takes JSON `{filename, content_base64}` (no multipart dependency).
- `.md`: parsed directly. `.zip`: unpacked **in memory** with `fflate`; nothing is written to disk.
- Limits: upload ≤ **1 MB**, total unpacked ≤ **2 MB**, ≤ **100 entries**. Over a limit → 4xx, nothing parsed.
- Only `.md` entries are read as text. The core is `SKILL.md`, else the only `.md`;
  everything else is listed in `ignored_files` and never read or executed.
- `parseSkillMarkdown(text, filename)`: simple `key: value` frontmatter (`name`,
  `description`, `type`), falling back to the first `#` heading and first paragraph;
  the body excludes the frontmatter. Problems (missing fields, unknown type, several
  `.md` files) are returned as `warnings`.
- Confirmation is a normal `POST /skills` with `source: 'imported_file'`. The service
  **forces `enabled = false`** for imported skills; the user enables them by hand after
  reading them ("needs vetting").

### Review-run integration
- `run-executor.ts` calls `loadAgentSkillBlocks(agent.id)` before `reviewPullRequest`:
  only `link.enabled && skill.enabled`, ordered by `agent_skills.order`, mapped to
  reviewer-core's `SkillBlock` `{name, description, body}`.
- After the run it counts each block's tokens with `adapters/tokenizer`
  (`Tokenizer.count`, fallback `approxTokens`) and writes `skills_detail` (in prompt
  order) and `skills_tokens` to the trace's `prompt_assembly`.
- No enabled skills → `skills` is empty, the prompt has no Skills section, and both
  trace fields are absent.

### Trust model
Skills are **instructions**, so reviewer-core does not wrap them in `<untrusted>`.
Trust is established here, before a skill can reach a prompt: imported content is
shown in a preview, saved disabled, and enabled only by an explicit user action.
Archives are parsed, never executed; non-markdown entries are never read.

## Acceptance criteria
1. CRUD on `/skills` works; a duplicate name in the workspace returns 409; invalid
   name / description / body returns 400.
2. A body change bumps `version` and adds a `skill_versions` row; other edits do not.
   Versions are listed and readable by number.
3. `agent_count` and `skill_count` are correct after linking and unlinking.
4. `POST /agents/:id/skills` replaces the links in one transaction, keeps the given
   order, stores `enabled`, and rejects `skill_id`s from another workspace.
5. Import preview: `.md` with frontmatter parses into name / description / type / body;
   a `.zip` with `SKILL.md` plus scripts returns only the markdown core and lists the
   rest in `ignored_files`; limit breaches are rejected; nothing is persisted.
6. `POST /skills` with `source: 'imported_file'` saves `enabled = false` even if `true` is sent.
7. A review run passes only skills enabled at both levels, in link order; the trace has
   `skills_detail` (`id, name, version, tokens`) and `skills_tokens`.
8. Seed contains **Test Quality Reviewer**.
9. `pnpm test`, `pnpm test:integration`, `pnpm typecheck` and `pnpm lint:arch` pass.
10. **Control experiment** (procedure in
    [`docs/skills/test-quality/README.md`](../../docs/skills/test-quality/README.md#3-control-experiment)):
    on a PR with a branchy function and a happy-path-only test, Test Quality Reviewer
    without skills has no Skills block in the trace; with the four skills it flags the
    uncovered branch and a missing edge case, and the trace shows four `### Skill:` blocks
    with "+N tokens". A disabled skill is absent from the block.

## Control experiment results
_To fill in after the manual run._

| Run | Skills enabled | Skills tokens | Findings (severity · title) | Cost |
|---|---|---|---|---|
| A | none | — | | |
| B | all 4 | | | |

Notes:
