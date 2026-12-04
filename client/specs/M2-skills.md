# M2 — Skills (client)

Data side: [`server/specs/M2-skills.md`](../../server/specs/M2-skills.md).
Prompt format: [`reviewer-core/specs/M2-skill-blocks.md`](../../reviewer-core/specs/M2-skill-blocks.md).

## Goal
Let users create, edit, version, import and enable skills, link them to agents in a
chosen order, and see in the run trace which skills reached the prompt and what they
cost in tokens.

## Scope / Non-goals
| # | What | Where | New / changed |
|---|---|---|---|
| 1 | **Skills** item in a new **SKILLS LAB** nav group (with Agents, moved from WORKSPACE) | sidebar, `src/vendor/ui/nav.ts` | changed |
| 2 | Skills list on the left + "Select a skill" on the right (opens the first skill if any) | `/skills` | new |
| 3 | Skill detail, **Config** tab | `/skills/:id` | new |
| 4 | Skill detail, **Preview** tab | `/skills/:id?tab=preview` | new |
| 5 | Skill detail, **Versions** tab | `/skills/:id?tab=versions` | new |
| 6 | Create: empty Config form; after save `router.replace('/skills/:id')` | `/skills/new` | new |
| 7 | **Import** drawer (file → preview → save) | Drawer over `/skills` | new |
| 8 | **Skills** tab in the agent editor | `/agents/:id?tab=skills` | new |
| 9 | "N skills" on the agent card (`skillCount={agent.skill_count}`) | `/agents` | changed |
| 10 | Skills block with tokens in the run trace | Run trace drawer `TraceBody` | changed |

Layout is master–detail, like Agents: the same left list on `/skills`, `/skills/new` and
`/skills/:id`; pages are thin.

**Skills list** (`src/app/skills/_components/SkillsList`)
- Header "Skills" + **Add Skill ▾** (Create → `/skills/new`, Import… → `ImportSkillDrawer`), search.
- `SkillCard`: Sparkles icon in the type colour, mono name, enabled `Toggle`, one-line
  description, type badge (rubric blue, convention green, security red, custom grey),
  source label (Manual / Extracted / Community / Imported), footer "N agents"
  (`agent_count`). Disabled skills are muted; an imported skill never enabled shows
  **needs vetting**.
- Skeleton / Empty / Error states.

**Skill detail** (`SkillDetail`)
- Header: icon, name, type badge, version badge `vN`.
- **Config**: Enabled toggle; Name (kebab-case), Description (hint: the description is
  the skill's interface, write it as a directive, e.g. "Flag tests that…"), Type select;
  **Skill body** editor framed with a `<name>.md` header, an `unsaved` badge while dirty,
  and `~N tokens` (client estimate `ceil(chars/4)`, labelled approximate). `BodyEditor` =
  mono `Textarea` + line-number column with synced scroll. Save / Cancel; Delete with
  confirm in a danger section.
- **Preview**: "Rendered as the reviewing agent receives it": the kit `Markdown` renders
  the exact prompt block (`### Skill: <name>`, `> description`, body) built by a helper
  that mirrors reviewer-core's `renderSkillBlock`. Shows saved data, not the draft.
- **Versions**: `vN · date` list; click shows that body read-only; **Restore this
  version** = `PUT /skills/:id {body}`, which creates a new version.

**Import drawer** (`ImportSkillDrawer`)
- `<input type=file accept=".md,.zip">` → base64 → `POST /skills/import/preview`.
- Shows a trust notice (a foreign skill is foreign instructions in the agent's prompt;
  executable files are not processed), editable name / description / type, the body via
  `Markdown`, `ignored_files`, `warnings`.
- **Save (disabled until vetted)** → `POST /skills` with `source: 'imported_file'` →
  navigate to `/skills/:id`.

**Agent Skills tab** (`AgentEditor/_components/SkillsTab/`)
- Header "Skills · N of M enabled" + filter; hint "Order matters…".
- Rows: grip (native HTML5 drag and drop), enabled checkbox, name, type badge, ↑/↓, unlink.
- "Link skill" dropdown with unlinked skills.
- Every change saves the full `links` array at once via `useSetAgentSkills`
  (optimistic, invalidates `["agents"]` and `["skills"]`). Reorder logic: `moveItem` in `helpers.ts`.

**Trace**: the Skills block in `TraceBody` shows "+N tokens" (`skills_tokens`) and a
`name · vN · tokens` list (`skills_detail`); legacy traces without these fields render as before.

**Hooks** (`src/lib/hooks/skills.ts`, exported from `hooks/index.ts`): `useSkills`,
`useSkill`, `useCreateSkill`, `useUpdateSkill`, `useDeleteSkill`, `usePreviewSkillImport`,
`useAgentSkills`, `useSetAgentSkills`.

**Non-goals**
- Skill **Evals** / **Stats** tabs and the **Run on evals** button (M6). The agent **Stats** tab was added to M2 after the first cut (KPIs, most-used skills, findings by week × severity and by category, run history; "most-pulled memory" waits for M7 memory).
- **pull % / accept %** on the skill card.
- Syntax highlighting in the body editor; no new client dependencies (no DnD library, no editor).
- Import from a URL; community catalog.

## API / contract changes
Uses the server routes in [`server/specs/M2-skills.md`](../../server/specs/M2-skills.md#api--contract-changes).
`@devdigest/shared` types are imported with `import type` only; `SkillType` and
`SkillSource` values are mirrored as client constants. Strings live in
`messages/en/skills.json` (`page.menu.create/import`, `editor.*`, `import.*`) and
`messages/en/agents.json > skills`.

## Acceptance criteria
1. A skill can be created, edited (the `unsaved` badge and `~N tokens` update while
   typing), enabled/disabled and deleted from the UI.
2. Preview shows `### Skill: <name>` followed by the description and body.
3. Versions lists history; Restore issues a `PUT` and a new version appears.
4. Import of a `.md` shows the parsed preview; saving creates a disabled skill with
   **needs vetting**; ignored archive entries are listed.
5. The agent Skills tab links, unlinks, toggles and reorders (drag and ↑/↓); the header
   counts "N of M enabled"; the agent card shows "N skills".
6. The trace Skills block shows "+N tokens" and the per-skill list.
7. New components appear in `Showcase.tsx`.
8. Tests: `SkillCard`, `SkillsTab` (toggle, ↑/↓, counter), `ImportSkillDrawer`
   (preview → confirm, mocked hooks), `moveItem`, skill `ConfigTab` (unsaved badge, token
   counter), `VersionsTab` (restore calls `PUT`), `PreviewTab` (renders `### Skill:`),
   Showcase smoke. e2e `e2e/specs/08-skills.flow.json`: create → see in list → Preview →
   link to an agent → "1 of 1 enabled".
