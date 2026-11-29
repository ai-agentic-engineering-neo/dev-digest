# M2 — Skills: gaps against the design

**Status:** implemented, not merged · source: «DevDigest Design (standalone)», screens Skill Editor, Agent Editor,
app shell, Run Trace · parent spec: `m2-skills.md`

## Skills (`/skills`)
1. List column 290px; header 16px title, «Add Skill» menu 220px: «Import from file», divider,
   «Create from scratch».
2. Skill card: padding 13, bottom gap 8; selected = `--border-strong` + `--bg-hover` (not accent);
   disabled = whole card 0.6; name mono 12.5; description 12; small type badge (10.5); source as
   icon + text, not a badge; footer split by a top border, no dots, accept coloured (≥60% ok, else
   warn), hidden when no agent uses the skill. `custom` type colour is grey.
3. Header: type-coloured icon box, name 16 mono, small type badge, version badge with commit icon.
4. Tabs without icons.
5. Config (max 760): «Configuration» + version badge; hint under the body; «Save skill», «Cancel»,
   right note «Saving snapshots the body as vN+1»; separate «Delete skill» block at the bottom.
6. Body editor: fixed height 460, radius 8, `--bg-surface`, gutter 40, line height 21, grey «unsaved»
   badge; headings `--accent-text` bold, lists `--text-secondary`.
7. Preview (max 720): «Preview» heading, caption, card; h1 20 / h2 15.5 / h3 13.5, text 13 secondary,
   bordered code blocks.
8. Stats: uppercase tile labels, muted suffixes, accept-rate score ring; two cards side by side
   (agents with icon box and mono «Open»; category donut, security red, bug amber, perf violet, style
   blue). Empty state «No usage yet» when no agent uses the skill.
9. Versions (max 720): heading + «N versions» badge, explanation line, version chip (accent for the
   current one), stronger border on the current row, date `YYYY-MM-DD`, «Current» badge with a dot.

## Agents
10. `/agents` is master-detail like the design: list column 280 (title, «Add Agent» menu with
    «Create from scratch» + templates, search) and the editor of the first agent. Empty state with
    «Create your first agent» and «Start from template».
11. Agent card: padding 13, name 13.5, description 12, no trash button (delete moves to a block at
    the bottom of Config).
12. Editor header: icon + name only (no model / disabled badges). Tabs without icons.
13. Skills tab (max 680): «N of M enabled» accent badge, filter (200px) in the header row, hint
    «… Drag to reorder.», every row has the drag icon, compact rows (padding 10/12, gap 6), linked
    `--bg-hover`, unlinked 0.7, mono 12.5 name, small type badge. No «Manage skills» link.
14. Config: token counter on the right of «System prompt».

## Shell and run trace
15. Sidebar item sizes as in the design (padding 6/9, 13px) with the active accent bar visible.
16. Trace «Configuration»: «Skills loaded» badges (contract `config.skills`, added). Prompt blocks:
    click opens the searchable dialog; row shows copy and «expand».

## Kept on purpose (differs from the design)
- Future milestones, no backend: import by URL / community search, evals (agent and skill), agent
  Stats / CI tabs, per-agent run stats on cards, the «Run Review» menu on the agent header, extra
  sidebar sections.
- Plan requirements the design does not show: «Change note», the description hint, «in runs with this
  skill», tokens in the trace.
- Existing features: extra agent settings (provider, strategy, CI gate, repo intel), theme toggle.
- The body hint is reworded: name, type and description are sent to the model too.
- Global primitives of `vendor/ui` (buttons, badges, tabs are 0.5–1px larger than in the design):
  changing them restyles every screen.
