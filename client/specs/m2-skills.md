# M2 — Skills (client)

**Status:** implemented, not merged · branch `refactor/onion-architecture` · API and semantics: `server/specs/m2-skills.md` · visual details: `m2-skills-design-gaps.md` (wins where they differ)

## Goal
Manage skills (reusable markdown instructions) and attach them to agents in a chosen order.

## Scope
In: navigation, `/skills` master-detail, create / edit / delete, import dialog, versions, stats, the agent's
Skills tab, skill count on the agent card, skills tokens in the run trace.
Out: import by URL / community, evals (placeholder only).

## Design

### Navigation
Sidebar section **SKILLS LAB** → Skills, Agents.

### `/skills` (master-detail like the agents page; `app/skills/page.tsx`, `app/skills/[id]/page.tsx`, tab in `?tab=`)
- **List** (left): title, **+ Add Skill ▾** (Import from file / Create from scratch), search, cards: type-coloured icon,
  name (mono), enabled toggle, description, type badge + source badge (Manual / Extracted / Community /
  Imported), footer «N agents · X% pull · Y% accept» («—» without data). A disabled skill is dimmed.
- **Header** (right): name, type badge, `vN` badge, **Run on evals** (disabled, tooltip «Coming with Evals»).
- **Config**: «Configuration vN», Enabled toggle, Name*, Description (hint: the description is the skill's
  interface, write it as a directive: «Flag X when Y»), Type select, **Skill body*** editor: header
  `<name>.md`, «unsaved» badge, `N tokens` counter (`POST /skills/count-tokens`, debounced), line numbers,
  highlighting of markdown headings / lists / `**bold**` (own light highlighter over a textarea, no new
  dependency). **Change note** field appears when the body changed. Save / Cancel. Delete with confirmation.
- **Preview**: «Rendered as the reviewing agent receives it», body through the safe `Markdown`.
- **Evals**: placeholder.
- **Stats**: 4 tiles (Used by, Pull frequency, Accept rate with a ring, Findings 30d), «Agents using this
  skill» with Open → `/agents/:id?tab=skills`, donut «Findings by category» (recharts; legend shows counts),
  captioned «in runs with this skill».
- **Versions**: «Version history · N versions», rows vN / note / date; current marked «Current», others have
  **Diff** (dialog, line diff against the current body, own LCS helper) and **Restore** (confirm → new version).
- **Create from scratch**: the right pane in creation mode (the empty Config form); Save → `/skills/:id`.
- **Import from file**: dialog in 2 steps: pick `.md` / `.zip` → preview (trust banner: someone else's skill is
  someone else's instructions in your agent's prompt; editable name / type / description; rendered body;
  list **Ignored files — not extracted, never executed**) → **Save skill** → open the new skill.
- **Empty state**: no skills, with Create / Import.

### Agent editor, tab `?tab=skills`
«Skills · N of M enabled», filter, hint that order matters; linked skills first in their order, then the rest;
checkbox = linked; drag handle (native HTML5 drag and drop, plus Alt+↑ / Alt+↓); type badge; a globally
disabled skill is dimmed and marked «disabled globally». Every change → `POST /agents/:id/skills {skill_ids}`.

### Elsewhere
`AgentCard` shows `skill_count`; the run trace's Skills block shows `~T tokens`.
Hooks in `lib/hooks/skills.ts`; strings in `messages/en/{skills,agents,runs}.json`;
`@devdigest/shared` only through `import type`.

## Acceptance
Component tests: `SkillCard`, `SkillsList`, `ConfigTab` (unsaved, change note), `VersionsTab` (diff /
restore), `ImportModal`, `StatsTab`, agent `SkillsTab` (toggle / reorder → payload). `pnpm test`,
`pnpm typecheck`; checked in a real browser (dark theme, drag reorder, tabs).
