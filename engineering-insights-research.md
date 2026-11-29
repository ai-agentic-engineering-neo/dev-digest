# engineering-insights / LEARNINGS.md — research collection

All materials found while working on the engineering-insights skill (capture
learnings loop) for the course. Grouped by topic. Each entry: the gist + what to
take from it + link.

---

## 1. Core guides on the learnings loop (must-read)

### MindStudio — Self-Learning AI Skill System with Learnings.md + Wrap-Up Skill
24.03.2026. The most complete practical guide. Read in full.
https://www.mindstudio.ai/blog/self-learning-ai-skill-system-learnings-md-wrap-up

What to take:
- **Ready-made file structure** (fixed sections): What Works · What Doesn't Work
  · Codebase Patterns · Tool & Library Notes · Recurring Errors & Fixes ·
  Session Notes (datestamped) · Open Questions.
- **Vague vs useful examples:** "Promises can be tricky" (bad) →
  "Promise.all() in the ingestion pipeline times out after 30 items — use
  Promise.allSettled() with batches of 10" (good). "be careful with async" →
  "checkout-flow state always goes through Zustand (cartStore.ts), because the
  cart is shared by 3 components".
- **Three ways to trigger wrap-up:** a `/wrap-up` slash command
  (.claude/commands/wrap-up.md), an automatic hook (PostToolUse/Stop), a manual
  prompt. Conclusion: manual is unreliable — "if you skip the wrap-up, the system
  doesn't learn".
- **Ready-made text for CLAUDE.md:** a Session Context section ("before starting
  any work, read Learnings.md… treat as high-confidence guidance") + End of
  Session ("run /wrap-up… Do not skip this step").
- **Common mistakes:** not running wrap-up consistently; entries that are too
  generic; the file getting too long (>200 entries — signal-to-noise drops);
  conflicting entries; skipping the What Doesn't Work section.
- **Team mode:** append-only in PRs, a designated maintainer consolidates;
  agreed entry format; commit Learnings.md to the repo.
- **Cadence:** wrap-up after every session >30 min that involved a
  problem/solution/discovery; skip trivial edits. Quarterly review for cleanup.
- **FAQ:** wrap-up can corrupt the knowledge base (the LLM summarizes
  incorrectly) → LEARNINGS is a draft under review, a human spot-checks it;
  relation to RAG (it's "manual RAG without infrastructure").

### MindStudio — How to Build a Learnings Loop for Claude Code Skills
19.03.2026.
https://www.mindstudio.ai/blog/how-to-build-learnings-loop-claude-code-skills

What to take:
- A protocol in CLAUDE.md (Session Protocol): at the start — read LEARNINGS.md +
  briefly summarize; at the end — identify patterns/mistakes, append, do not
  overwrite (correct with a dated note).
- **Forced active reading:** "Before we begin, confirm you've read
  LEARNINGS.md and summarize the top 3 most relevant points" — forces
  processing rather than passive loading; it's also a sanity check that the file
  was read at all.
- LEARNINGS ≠ CLAUDE.md (different purposes); LEARNINGS ≠ a chat replay
  (an extracted insight, not a history).

### MindStudio — Compounding Knowledge Loop in Claude Code
Mechanics of session lifecycle hooks + a self-updating knowledge base.
https://www.mindstudio.ai/blog/compounding-knowledge-loop-claude-code

What to take:
- 5 hook types (PreToolUse, PostToolUse, Notification, Stop, SubagentStop);
  the most important one for capture is **Stop** (end of session).
- Problem statement: the agent lives in a context window, nothing persists after
  the session ends; "You repeat yourself constantly… makes the same class of
  mistakes as last week… institutional knowledge lives in your head, not the
  agent's".
- A basic example hook config in .claude/settings.json.

### MindStudio — Self-Learning Claude Code Skill with Learnings.md
Why the pattern works without RAG/vectors.
https://www.mindstudio.ai/blog/self-learning-claude-code-skill-learnings-md

What to take: "just a file that the previous version of Claude left notes in for
the current version to read"; markdown is the right format (Claude reads/writes
it natively); long-context research shows models apply structured context better
than they reconstruct knowledge from scratch.

### MindStudio — Self-Evolving Claude Code Memory with Obsidian + Hooks
A Stop hook writes to an Obsidian vault via the Anthropic API.
https://www.mindstudio.ai/blog/self-evolving-claude-code-memory-obsidian-hooks

What to take:
- The full Stop-hook flow: a script reads the session transcript from local
  storage → sends it to Claude with an extraction prompt → gets structured
  insights → writes markdown to the vault → future sessions read it.
- **4 capture categories:** Patterns · Mistakes · Decisions · Context (each in
  its own subfolder + an auto-index). This is the basis for our 4 categories.

### MindStudio — What Is Claude Code Auto-Memory
How the agent appends knowledge between sessions on its own.
https://www.mindstudio.ai/blog/what-is-claude-code-auto-memory

What to take: an overview of the auto-memory mechanism; what to store
(build/test commands, conventions, architectural decisions, env quirks); early
review of entries prevents errors from accumulating.

---

## 2. Self-improving CLAUDE.md (related pattern)

### dev.to / Aviad Rozenhek — Self-Improving AI: One Prompt That Makes Claude Learn From Every Mistake
https://dev.to/aviad_rozenhek_cba37e0660/self-improving-ai-one-prompt-that-makes-claude-learn-from-every-mistake-16ek

What to take:
- The idea of meta-rules: "we have thousands of tokens of cognition at the start
  of every session — why treat CLAUDE.md as static when we could turn it into a
  self-improving system".
- Compounding: session 1 — Claude makes 3 mistakes, you apply the prompt 3 times →
  3 new rules; session 2 — it reads the rules at the start, those mistakes are
  gone.
- Rules for writing entries: lead with the "why", NEVER/ALWAYS, be concise,
  update the summary.

### dev.to / evoleinik — CLAUDE.md: Building Persistent Memory for AI Coding Agents
https://dev.to/evoleinik/claudemd-building-persistent-memory-for-ai-coding-agents-5322

What to take (the best real-world quotes):
- "Add to Learnings: Prisma Accelerate has 5MB response limit — use select not
  include" — an example of a one-line entry.
- Workflow: during the session, flag things mentally → add once the fix is
  confirmed; at the end, "Review this session and add any non-obvious findings…
  only if genuinely useful"; monthly — delete fixed bugs / duplicates / things
  never needed.
- **Compounding effect:** "After 3 months… the agent feels like a team member
  who's been on the project for months, not a contractor starting fresh every
  morning".
- Limits: it's not a replacement for documentation; the format is optimized for
  LLMs (terse, declarative); it's not a crutch for bad tooling (if the agent
  forgets how to run tests, maybe the test command is too long — fix the root
  cause).

---

## 3. Official from Anthropic

### Anthropic — Lessons from building Claude Code: How we use skills
2 weeks ago. Skills in active use inside Anthropic (hundreds of them).
https://claude.com/blog/lessons-from-building-claude-code-how-we-use-skills

What to take:
- "Common misconception: skills are just markdown files. They're folders that can
  include scripts, assets, data" — supports our slide on anatomy.
- **Dynamic hooks in skills:** a skill can register hooks that live only while
  the skill is active, only for this session — "for opinionated hooks you don't
  want always on". Examples: /careful (blocks rm -rf, DROP TABLE, force-push),
  /freeze (blocks Edit outside a specific folder while debugging).

### Anthropic — Skill authoring best practices
https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices

What to take (writing rules, also applicable to insights):
- description = the discovery interface; include "what it does" AND "when to use
  it"; always third person (it's injected into the system prompt).
- test on every model you'll work with (Opus vs Haiku — different levels of
  detail); skill names in gerund form.
- skills act as additions to models — effectiveness depends on the base model.

---

## 4. Existing analogous skills (implementation examples)

### glebis/claude-skills — retrospective skill
6 days ago. A ready-made session retrospective skill.
https://github.com/glebis/claude-skills

What to take: `/retrospective` (current session), `/retrospective today` (all
sessions for the day, multi-session mode), `/retrospective 2026-05-24` (a
specific date); "reviews conversations, extracts learnings, updates skills";
"Use when: end of work day to capture learnings across all sessions".

### mcpmarket — Lessons Learned (AI Development Retro)
https://mcpmarket.com/tools/skills/lessons-learned-retrospectives

What to take: parses build summaries → proposes lessons → formats them into
LESSONS.md → optionally updates CLAUDE.md; "enforces high quality standards…
prevents generic platitudes… focuses on actionable, transferable technical
knowledge".

### mcpmarket — CLAUDE.md Lessons Manager
https://mcpmarket.com/tools/skills/claude-md-lessons-manager

What to take: automatic extraction from chat history + terminal output;
session-end reminders; **duplicate detection and rule consolidation** (to keep it
lean).

### omega-memory / Omega (MCP) — Reddit draft with real-world experience
https://glama.ai/mcp/servers/@omega-memory/Omega/blob/.../docs/reddit-drafts.md

What to take (a real case from r/ClaudeAI): "6 months as a daily driver; biggest
friction — context loss, 10–15 min every session re-explaining architecture, code
preferences, past debugging". Before/After: "We chose PostgreSQL for ACID, not
Redis" — used to explain it every time, now the agent starts already knowing the
decision.

---

## 5. Related (context management, skills as code)

### MindStudio — Claude Code Skills: Code Scripts vs Markdown Instructions
01.04.2026. Why scripts > markdown.
https://www.mindstudio.ai/blog/claude-code-skills-code-scripts-vs-markdown-instructions
What to take: executable scripts cut tokens by up to 90% and make tasks more
reliable — supports Capability Uplift and the idea that "a detector in code is
more reliable than the model".

### MindStudio — Skills vs Hooks: difference and when to use each
30.04.2026.
https://www.mindstudio.ai/blog/claude-code-skills-vs-hooks-difference
What to take: "hooks aren't called by Claude — the system calls them"; three-tier
memory (capture everything / curate what matters).

### MindStudio — Context Compounding Explained
https://www.mindstudio.ai/blog/claude-code-context-compounding-explained
What to take: shorter, focused sessions = lower peak context; CLAUDE.md as a
fixed-size system input (it doesn't compound with history).

---

## 6. Ready-made skill design for the course (synthesis of everything above)

**Name:** engineering-insights. **Writes to:** the LEARNINGS.md of whichever
module the task touched (apps/client, apps/server, packages/reviewer-core,
packages/repo-intel) — each has its own file. **Mode:** append-only.

**LEARNINGS.md sections** (from MindStudio, adapted to the 4 categories):
- What Works (Pattern) · What Doesn't Work (Mistake/antipattern) ·
  Codebase Patterns + Tool/Library Notes (Context) · Decisions (decisions with
  the reason) · Recurring Errors & Fixes · Session Notes (datestamped) ·
  Open Questions.

**Trigger:** dual — at the end of a task (wrap-up) + capture as you go when
something is non-obvious. Cadence: sessions >30 min with a
problem/solution/discovery.

**Entry format:** date + category + gist + evidence as file:line. Actionable
"cold" (usable without context).

**Anti-banality:** the test "if this would be obvious to anyone reading the code,
don't write it". Vague vs useful — examples from MindStudio.

**Control:** monthly prune (stale = harmful); conflict resolution; a limit of
~200 entries or splitting into domain files; LEARNINGS is a draft subject to
spot-checks; git versioning.

**Closing the loop (CLAUDE.md):**
- Session Context: "before work, read LEARNINGS.md; treat as high-confidence
  guidance unless told otherwise".
- End of Session: "run /engineering-insights to update LEARNINGS.md; do not skip".
- A start check that forces reading: "confirm you've read LEARNINGS.md and
  summarize top 3 relevant points".

**Course arc:** L01 — we write the skill, see the effect AND the unreliability
of auto-triggering → L06 — a Stop hook makes capture automatic and fail-safe
(because "if it requires a human trigger, it won't happen consistently enough to
be useful").
