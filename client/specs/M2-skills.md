# M2 — Skills in the product (UI)

Status: in progress

## Goal

Let a user create, edit, import, enable and link reusable review skills. Server
contracts: [server/specs/M2-skills.md](../../server/specs/M2-skills.md).

## Scope

| Route / place | What |
|---|---|
| Sidebar | `Skills` item (Sparkles) next to Agents |
| `/skills` | Grid of skill cards: name, type badge, source, description, enabled toggle. Search. `Add skill` dropdown → *Create from scratch* / *Import file or archive*. Card click → preview drawer (meta + rendered markdown, Edit, Delete). |
| `/skills/new`, `/skills/[id]` | Agent-editor layout: skills sidebar (search, Add skill, toggle, delete, "needs vetting") + skill pane with tabs in `?tab=`: **Config** (name, directive description, type, enabled, markdown body, sticky Save + unsaved/version status), **Preview** (rendered markdown + the exact prompt block and its tokens), **Versions** (history, line diff vs previous, restore body as a new version), **Stats** (prompt tokens, linking agents with prompt position, runs that included it → trace). |
| Import modal | Pick `.md` / `.zip` → server preview → editable name/description/type, body preview, used/skipped file list, trust warning → *Save skill* (saved disabled) or Cancel. Nothing is stored before confirm. |
| Agent editor `?tab=skills` | All workspace skills; checkbox = linked to this agent; linked ones ordered with up/down; order hint "earlier skills appear earlier in the prompt"; globally disabled skills marked. |
| Run trace drawer | Skills prompt block shows skill names + token count. |

Data: `src/lib/hooks/skills.ts` (`skillsKeys`), agent links in
`src/lib/hooks/agents.ts` (`agentSkillsKeys`). Copy: `messages/en/skills.json`.

## Acceptance criteria

- [ ] Skills list renders cards and toggling calls `PUT /skills/:id {enabled}`.
- [ ] Editor validates required fields and saves via create / update.
- [ ] Import modal shows preview + skipped files and only POSTs `/skills` after confirm.
- [ ] Agent Skills tab links/unlinks and reorders through `POST /agents/:id/skills {skill_ids}`.
- [ ] Trace skills block shows names and tokens.

## Out of scope

Import from URL, community search, Eval panel, drag-and-drop reorder.
