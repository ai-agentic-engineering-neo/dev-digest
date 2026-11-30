# Skills (M2) — client

- Nav group SKILLS LAB: Skills (`/skills`), Agents.
- `/skills`: card grid (name, type badge, description, global enabled toggle). Click a card →
  right-hand preview (markdown body, Edit, Delete). "Add" → Create | Import.
- Editor modal: name, description, type, body. Description hint: it is the skill's interface.
- Import: `.md` or `.zip`, parsed in the browser (`lib/skill-import.ts`). Only `SKILL.md`
  (or the single `.md`) is unpacked, max 256 KB; other files are listed as skipped and never
  stored or run. Editable preview with a trust warning; saved only on confirm, `source: imported_file`.
- Agent editor tab Skills: all workspace skills, linked first in order. Checkbox = enabled on
  this agent; reorder by drag or ↑/↓ on the handle; counter "{linked} of {total} enabled".
- Agent cards show `skill_count`. The run trace shows the skills block's token count.
