# M3 — Skills for review agents

Status: implemented, not merged (branch `feat/review-agent-skills`). One spec for all modules: reviewer-core, contracts, server, client, seed, e2e.

## Goal

A review agent today has one static system prompt. M3 adds **skills**: reusable markdown instruction blocks that
users create, edit and import, attach to several agents in a chosen order, and switch on or off. A run's trace shows
which skills went into the prompt and how many tokens they added.

A skill is text only: name, description, type, markdown body. It never runs anything.

## Background (what already exists)

- DB: `skills`, `skill_versions`, `agent_skills(agent_id, skill_id, order)` from `0000_init.sql`. No migration needed.
- API: `GET/POST /agents/:id/skills` and `AgentsRepository.linkedSkills / setSkills / linkSkill`.
- Contracts: `Skill`, `SkillType`, `SkillSource`, `AgentSkillLink` in `vendor/shared/contracts/knowledge.ts`.
- Engine: `PromptParts.skills` / `ReviewInput.skills` in reviewer-core, but the server never passed skills.
- Trace: `PromptAssembly.skills`; the client's `TraceBody` already renders a "Skills (dynamic)" block when set.
- Client: strings in `messages/en/skills.json` and `agents.json`, `AgentCard.skillCount`, `/skills` nav mapping.
- No skills module or page ever existed in git history (checked, including the `e07efea` cleanup).

## Decisions

1. **Attach = enable for that agent.** The checkbox in the agent's Skills tab links or unlinks a skill. The toggle on a
   skill card is a global kill switch for every agent. A run gets a skill only when it is linked **and** enabled.
2. **Skills go into the system message**: agent prompt → `## Skills` (one block per skill, in link order) →
   injection guard. This matches the design copy ("Skills are appended below it") and keeps the guard last.
3. **Import accepts `.md`, `.zip` and `.skill`** (the Claude skill format, core = `SKILL.md`). The server reads the
   archive; nothing is written to disk or executed.
4. **Imported skills are saved disabled.** An imported skill is someone else's instructions inside your agent's
   prompt; the user reviews the preview, saves, then enables it on purpose.
5. **Changing an agent's skill links bumps the agent version** and snapshots it, so `config.version` in a trace
   identifies the exact prompt.
6. **Zip reading uses `node:zlib`, not a library.** A small central-directory reader inflates only the entries we
   read, capped with `maxOutputLength`. (Adding `fflate` was blocked by a pnpm store mismatch, and the reader avoids
   a new dependency.)

## Requirements

### Storage and list
- Server module `skills` with CRUD; the database is the source of truth.
- Skills page: card grid (name, type, description, enabled toggle). A click opens a side preview. "Add Skill" offers
  *Create skill* / *Import from file*.

### Editor
- Form: name, description, type, markdown body.
- The description is the skill's interface: phrase it as a directive (when and what the agent must do). The field's
  hint says so.
- Saving a changed body creates a new immutable version; metadata or `enabled` changes do not.
- Names are unique per workspace (case-insensitive).

### Linking to an agent
- Skills tab in the agent editor: attach/detach, reorder, "N of M enabled" counter, filter.
- Order defines the order of blocks in the prompt. Changes save immediately (no Save button, as in the design).

### Import
- Upload `.md` or an archive; the server extracts the skill core and returns a preview. **Nothing is saved until
  the user confirms.**
- Archive rules:
  - `SKILL.md` at the root or inside one top-level folder is the core. Its frontmatter gives `name`, `description`,
    optional `type`; other keys (`allowed-tools`, `disable-model-invocation`, …) are ignored with a warning.
  - `references/*.md` next to `SKILL.md` is shown in the preview only, never merged into the body.
  - Everything else is listed as **skipped** with a reason and never decompressed: `executable` (scripts/, .sh,
    .py, .js, binaries…), `unsafe_path` (`..`, absolute, backslash), `symlink`, `encrypted`, `system_file`,
    `not_imported`.
  - Limits: upload ≤ 1 MB, ≤ 200 entries, `SKILL.md` and each reference ≤ 64 KB after inflating, ≤ 1 MB inflated
    in total. ZIP64 and non-deflate entries are rejected.
- Without frontmatter: name from the first heading (else the file name), description from the first paragraph.

### New agent
- **Test Quality Reviewer** checks test quality: uncovered branches, missed corner cases, over-mocking, flaky
  patterns. It has four skills, in this order:
  1. `test-branch-coverage` (rubric): every new branch, early return and catch needs a test.
  2. `test-corner-cases` (rubric): empty / 0 / null / max inputs, error paths, concurrency.
  3. `mocking-discipline` (convention): don't mock the unit under test or pure functions; assert behaviour, not
     mock calls.
  4. `flaky-test-patterns` (custom): real time and timers, `sleep`, ordering, network, shared state. **Not seeded:
     imported through the UI** from `server/fixtures/skills/flaky-test-patterns/` (with a `scripts/` file that
     must show as skipped).
- Its system prompt is deliberately generic, so the skills make the difference.

### Control experiment
- PR #485 in `acme/payments-api` (seeded by `seed-skills-demo.ts`): a feature whose test covers only the happy path,
  with an untested branch, a missing boundary case, a mocked unit under test and a `setTimeout` in the test.
- Run Test Quality Reviewer without skills (all unlinked) → misses them. With the four skills → flags the uncovered
  branch and the boundary case.
- Open the run trace → Prompt assembly: a Skills block with skill names and the tokens they added.

## Contracts (both `server/src/vendor/shared` and `client/src/vendor/shared`)

`knowledge.ts`
- `SkillSource` + `imported_file`.
- `Skill.agent_count?`, `Agent.skill_count?`.
- `CreateSkillInput` (name ≤ 80, description ≤ 500, type, body ≤ 64 000, `source?: manual | imported_file`,
  `enabled?`), `UpdateSkillInput` (partial, no source).
- `SkillVersion`, `SkillImportRequest { filename, content_base64 }`,
  `SkillImportPreview { draft {name, description, type, body}, files [{path, size, status, reason}], warnings }`.
- `AgentSkill` = `AgentSkillLink` + name, description, type, enabled, version.

`trace.ts`
- `PromptAssembly.skills_tokens?`, `PromptAssembly.skills_used?: [{ id, name, version, tokens }]`.
- `assembly.system` stays "agent prompt + guard"; `assembly.skills` is the skills section. The message actually sent
  is system prompt → skills → guard.

DB: the `skills.source` text enum gains `imported_file` (TS-only enum, no CHECK constraint, no migration).

## API

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/skills` | – | `Skill[]` with `agent_count` |
| GET | `/skills/:id` | – | `Skill` |
| POST | `/skills` | `CreateSkillInput` | 201 `Skill` (imported → `enabled: false` unless set) |
| PUT | `/skills/:id` | `UpdateSkillInput` | `Skill` (body change → `version + 1`) |
| DELETE | `/skills/:id` | – | `{ ok: true }` (links cascade) |
| GET | `/skills/:id/versions` | – | `SkillVersion[]`, newest first |
| POST | `/skills/import/preview` | `SkillImportRequest` (route bodyLimit 2 MiB) | `SkillImportPreview`, saves nothing |
| GET | `/agents/:id/skills` | – | `AgentSkill[]` in order |
| POST | `/agents/:id/skills` | `{ skill_ids }` or `{ skill_id, order? }` | `AgentSkill[]` |

`POST /agents/:id/skills` now rejects skill ids from another workspace (422), runs in one transaction and bumps the
agent version when the ordered set changes. Every new or changed route declares a `response` schema.

## Changes by module

**reviewer-core** — `src/prompt.ts`: skills move from the user message to the system message; a closing
`</untrusted>` inside a skill body is neutralised. Update `README.md`, the `CLAUDE.md` gotcha about unused slots, and
`docs/agent-prompts/README.md`.

**server**
- `src/adapters/archive/` — `ArchiveReader` port + `ZipArchiveReader` (node:zlib).
- `src/modules/skills/` — `domain.ts` (markdown parsing, archive plan, `renderSkillBlock`, `selectPromptSkills`,
  version rule), `ports.ts`, `service.ts`, `repository.ts`, `module.ts`, `routes.ts`, `constants.ts`, `index.ts`
  (public API for the reviews module). Registered in `modules/index.ts`. Follows the onion-architecture skill.
- `src/modules/agents/` — `skill_count` in `Agent`, `AgentSkill` responses, workspace check, transactional
  `setSkills` with version bump.
- `src/modules/reviews/run-executor.ts` — load linked skills, keep enabled ones in order, render one block each, pass
  them to `reviewPullRequest`, log `Skills: N linked, M enabled → T tokens [names]` and each skipped (disabled) skill,
  write `skills_tokens` / `skills_used` into the trace with `container.tokenizer`.
- Seed: Test Quality Reviewer + three skills in `seed.ts` / `seed-prompts.ts` (idempotent by name);
  `seed-skills-demo.ts` (PR #485, `--remove`) outside `pnpm db:seed`; import fixture in `server/fixtures/skills/`.

**client**
- Nav: `SKILLS LAB` group with Skills (`/skills`, `g s`) and Agents.
- `lib/hooks/skills.ts` with a `skillKeys` factory; `useAgentSkills` / `useSetAgentSkills` (optimistic).
- `/skills`: `SkillsListView`, `SkillCard`, `SkillPreviewDrawer`, `SkillEditorModal`, `ImportSkillModal` (preview
  first, trust banner, skipped files shown, Save only after preview).
- Agent editor: Skills tab (`SkillsTab`), drag to reorder (native HTML5 DnD + Alt+↑/↓), globally disabled skills
  muted with a "disabled globally" note.
- `AgentCard` gets `skill_count`; `TraceBody` shows skills tokens and `skills_used`.
- Strings in `messages/en/{skills,agents,runs}.json`. `@devdigest/shared` is imported with `import type` only.

## Tests

- reviewer-core: skills are in the system message between prompt and guard, in order, absent from the user message,
  omitted when empty; the engine passes them to the LLM.
- server unit: `parseSkillMarkdown`, `planArchive`, zip reader (nested root, skipped scripts, `..`, oversize entry,
  not a zip), `renderSkillBlock` / `selectPromptSkills`, version rule, `SkillsService` with fakes.
- server `*.it.test.ts`: CRUD + versions; preview writes nothing; `setSkills` rejects a foreign skill and bumps the
  agent version; a run with a stub LLM gets only enabled skills, in order, with `skills_tokens > 0`.
  Under OrbStack run with `DOCKER_HOST=…` and check that nothing is skipped.
- client: `SkillCard`, `SkillsListView`, `ImportSkillModal`, `SkillsTab`, `reorder` helper, `TraceBody` tokens.
- e2e: `08-skills.flow.json` — `/skills` lists a seeded skill; Test Quality Reviewer's Skills tab lists linked skills.

## Acceptance

Checked on 2026-11-29 against the dev stack (UI driven with agent-browser, model openrouter/deepseek-v4-flash).

- [x] A skill is created and edited in the UI; editing the body creates a new version.
- [x] Test Quality Reviewer has its four skills linked, one of them imported.
- [x] The import went through the preview; the archive's `scripts/` file is listed as skipped and was never run.
- [x] An enabled skill shows in the run log and trace as its own block with tokens; a disabled one does not.
- [x] The control experiment on PR #485 reproduces: without skills the gaps are missed, with skills they are flagged.
  Hit rate, 3 runs each (no skills → four skills): boundary case 0/3 → 3/3, mocked unit under test 1/3 → 3/3,
  `setTimeout`/flaky test named as such 0/3 → 3/3, uncovered branch 3/3 → 3/3 (found without skills too, but
  generically; with skills one finding per branch). So the uncovered branch is NOT a "missed without skills" case
  for this model; the boundary case is.

## Out of scope

- `pr-self-review` (the Claude Code skill on branch `feat/pr-self-review`): separate task.
- Import from URL and the community catalog (strings exist in `skills.json`, no feature).
- Per-agent enable flag on a link (decision 1).
- Agent editor **Stats** tab: next branch (`feat/agent-stats-tab`, spec `M4-agent-stats-tab.md`), started after this
  one merges. Agreed so far: drop the "Most-pulled memory" card (memory never reaches the prompt, no data); accept
  rate = accepted / (accepted + dismissed), "—" when nothing is decided; the category donut shows counts, not dollars;
  "Most-used skills" reads `skills_used` from traces, so only runs after M3 count.

## Risks

- **Model non-determinism**: "without skills → missed" may not hold on every run. Run it several times and report
  the hit rate honestly.
- Moving skills into the system message also changes the CI runner's prompt (same `assemblePrompt`).
- A new seeded agent may break tests that count agents; check e2e and `*.it.test.ts`.
- Contract copies drift; diff both copies after every change.
