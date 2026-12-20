@AGENTS.md

## Claude Code specifics
- The VS Code extension may not auto-load nested `<package>/CLAUDE.md` —
  read it explicitly before working in a package (it imports that package's
  `AGENTS.md` and adds the Claude-only rules).
- Capture insights with the `engineering-insights` skill
  (`.claude/skills/engineering-insights/`): run it right away when you learn
  something non-obvious, and again as a wrap-up before reporting a task done
  (and before `/compact` or `/clear`). Do not skip this step.
- Project subagents (implementation-planner, implementer-backend/ui, test-writer,
  architecture-reviewer, plan-verifier, doc-writer, researcher) and the
  orchestration flow → `.claude/agents/README.md`. Subagents never write
  `INSIGHTS.md`; the main session does.

## Continuous learning (feedback loop)
Mechanism = `engineering-insights` skill + `INSIGHTS.md` (per package; root `INSIGHTS.md`
for cross-package/process lessons: planning, research, agents/tools, token cost). Do not
add a parallel file.
- **When the user corrects you** (code, plan, architecture, research, way of working):
  decide if it is a *repeatable mistake*, a *stable preference* or a *one-off task
  decision*. Only the first goes to `INSIGHTS.md` (write it unprompted, via the skill's
  append script); preferences → auto-memory; one-offs → nowhere.
- **Entry content:** Context (when it applies) · Mistake (and its cause) · Lesson (right
  approach + how to prevent). The skill's `Insight / Rule / Evidence` fields carry exactly
  this: Insight = Context + Mistake, Rule = Lesson, Evidence = proof.
- **Never record:** temporary fixes, unverified guesses, conversation history, secrets.
- **Before adding:** grep for a similar entry; extend or supersede it instead of duplicating.
  `INSIGHTS.md` is append-only — consolidation goes through `INSIGHTS.proposed.md`.
- **Before a task:** grep the package `INSIGHTS.md` (and root) for task keywords and read
  only the matching entries; never load whole files or `@import` them.
- **Promotion:** a rule that applies to *every* task and is short enough for one line
  belongs here in CLAUDE.md, not in `INSIGHTS.md`.
- **Growth:** when a file passes ~300 lines, propose a consolidated version with a short
  category index (skill §9).

## Token economy (main session)
Rules per stage (spec → metrics) live in one place: `.claude/agents/CONTEXT.md` §9 — do not copy them.
Main-session essentials: Grep then `Read` with `offset`/`limit`; short command output (`--stat`, `tail`); targeted tests
after a change, full suite only at the gates; before `/compact` or `/clear` write `sdd-state.json` and run the
`engineering-insights` wrap-up. Never trade a gate, approval, locked test or security check for tokens.

## Communication: Progressive Disclosure
Max signal, min noise. Format only — analyse as deeply as needed.
1. Lead with the conclusion, then numbered points (stable numbers, so the user can ask "expand #3"); each point self-contained: what, why it matters, how to apply.
2. Add short code/tables/comparisons only when they help; research/architecture → recommendation, trade-offs, primary-source links.
3. No restating the request, known context or prior conclusions; no intros, outros or obvious filler.
4. Readable by design (sources: Anthropic prompting best practices, NN/g "How users read on the web"; people scan, they do not read word by word):
   - Match format to content: simple question → 1-3 sentences, no headers; steps → numbered list; discrete items (files, risks) → flat bullets, one level; comparison over 2+ criteria (options, with vs without, per-case status) → table of ≤4 columns with short cells; reasoning and trade-offs → short prose, not chopped bullets.
   - Visuals: use a table for numbers and results; use a mermaid diagram for flows, dependencies or states only when it renders (web, artifacts, a preview), otherwise an ASCII block or an `A → B → C` chain. Charts only where they render.
   - One idea per paragraph (≤3-4 sentences), conclusion first; headers only with 3+ sections; bold at most 1-2 key terms; no emoji, no filler openers or closing recaps.
   - Long output (logs, diffs, full lists) stays out of chat: give `file:line` or a short excerpt, the rest on request.
5. Depth, extra examples, deep analysis → on request. Never drop requirements, risks, constraints or technical accuracy for brevity.
