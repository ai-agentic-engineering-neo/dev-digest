# Skills (M2) — client

- Nav group SKILLS LAB: Skills (`/skills`), Agents.
- `/skills`: master-detail. Left: "Add Skill" (Create | Import), search (name, description,
  type), cards (type icon, name, enabled toggle, one-line description, type badge, source).
  The first skill is selected by default. Right: header (name, type, version, Delete) and tabs:
  - Config: inline form (name, description, type, body) + Save; the Enabled toggle saves at once.
    The draft resets on another skill or a new version.
  - Preview: the body rendered as markdown.
  - Versions: `GET /skills/:id/versions`, newest first; Restore saves that body as a new version.
- Create modal: name, description, type, body. Description hint: it is the skill's interface.
- Not built yet (no data until later milestones): Evals and Stats tabs, "Run on evals",
  per-card agents / pull % / accept %, version messages and Diff.
- Import: `.md` or `.zip`, parsed in the browser (`lib/skill-import.ts`). Only `SKILL.md`
  (or the single `.md`) is unpacked, max 256 KB; other files are listed as skipped and never
  stored or run. Editable preview with a trust warning; saved only on confirm, `source: imported_file`.
- Agent editor tab Skills: all workspace skills, linked first in order. Checkbox = enabled on
  this agent; reorder by drag or ↑/↓ on the handle; counter "{linked} of {total} enabled".
- Agent cards show `skill_count`. The run trace shows the skills block's token count.
