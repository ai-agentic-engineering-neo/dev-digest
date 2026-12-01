---
name: engineering-insights
description: Captures non-obvious engineering learnings from the current session into the relevant module's INSIGHT.md. Invoke proactively mid-session when encountering a surprising constraint, a tricky bug fix, a tool or library quirk, an architectural decision with a non-obvious reason, or an anti-pattern that was corrected. Also invoke at end of any session >30 min that involved a real problem, solution, or discovery. Never invoke for trivial or obvious findings — if it's visible from reading the code, skip it.
---

# engineering-insights

Writes dated, specific, actionable entries into the INSIGHT.md of whichever module the current task touched. Append-only — never rewrite existing entries; correct with a new dated note.

---

## When to capture

**Capture** when you discover:
- A constraint or invariant that isn't visible from reading the code
- A tool/library quirk not covered in its docs
- A mistake that was made AND fixed (most valuable — prevents repeating it)
- An architectural decision whose reason would be lost without documentation
- An open question that needs answering before the next session

**Skip** when:
- The finding is obvious from reading the code or the CLAUDE.md for this module
- It's a generic best practice ("use types", "handle errors") with no project-specific evidence
- It duplicates an existing entry

---

## Quality gate — required before writing

Every entry must pass: *"Would a new team member reading this entry know exactly what to do — without asking anyone?"*

| ❌ Noise | ✅ Signal |
|----------|----------|
| "Promises can be tricky" | "Promise.all() in the ingestion pipeline times out after 30 items — use Promise.allSettled() with batches of 10 · evidence: server/src/modules/repo-intel/pipeline/full.ts:47" |
| "be careful with async" | "groundFindings() is mandatory after every LLM call — bypassing it persists hallucinated line refs · evidence: reviewer-core/src/grounding.ts:1" |
| "migrations need to run" | "DB migrations are NOT auto-applied on boot — 'relation does not exist' at request time means pnpm db:migrate was skipped · evidence: server/src/app.ts:71" |

---

## Entry format

```
YYYY-MM-DD · <section> · <specific gist> · evidence: <file:line>
```

Use today's actual date. `evidence` is mandatory — file path relative to repo root + line number. If the finding spans multiple files, list the most relevant one.

---

## Sections (fixed — use exact header text)

Append under the matching section header. Newest entries at the top of each section.

| Section header | What goes here |
|----------------|----------------|
| `## What Works (Patterns)` | Approaches and solutions that worked — with why |
| `## What Doesn't Work (Mistakes / Antipatterns)` | Dead ends and anti-patterns — **most skipped, most valuable** |
| `## Codebase Patterns & Tool / Library Notes (Context)` | Conventions, architectural choices, dependency quirks |
| `## Decisions (with reasoning)` | Explicit decisions and their rationale — permanent record, never prune |
| `## Recurring Errors & Fixes` | Errors seen more than once + the fix |
| `## Session Notes` | Datestamped session summary (what was done, what changed) |
| `## Open Questions` | Unresolved questions for the next session |

---

## Module → INSIGHT.md mapping

Identify which files were read or edited this session. Write to the INSIGHT.md of each module touched:

| Files touched in… | Write to |
|-------------------|----------|
| `server/src/modules/repos/**` | `server/src/modules/repos/INSIGHT.md` |
| `server/src/modules/pulls/**` | `server/src/modules/pulls/INSIGHT.md` |
| `server/src/modules/reviews/**` | `server/src/modules/reviews/INSIGHT.md` |
| `server/src/modules/agents/**` | `server/src/modules/agents/INSIGHT.md` |
| `server/src/modules/polling/**` | `server/src/modules/polling/INSIGHT.md` |
| `server/src/modules/repo-intel/**` | `server/src/modules/repo-intel/INSIGHT.md` |
| `server/src/modules/settings/**` | `server/src/modules/settings/INSIGHT.md` |
| `server/src/modules/workspace/**` | `server/src/modules/workspace/INSIGHT.md` |
| `server/src/adapters/**` | `server/src/adapters/INSIGHT.md` |
| `server/src/platform/**` | `server/src/platform/INSIGHT.md` |
| `server/src/db/**` | `server/src/db/INSIGHT.md` |
| `server/src/prompts/**` | `server/src/prompts/INSIGHT.md` |
| `server/**` (other server files) | `server/INSIGHT.md` |
| `client/src/app/**` | `client/src/app/INSIGHT.md` |
| `client/src/components/**` | `client/src/components/INSIGHT.md` |
| `client/src/lib/**` | `client/src/lib/INSIGHT.md` |
| `client/**` (other client files) | `client/INSIGHT.md` |
| `reviewer-core/**` | `reviewer-core/INSIGHT.md` |
| `e2e/**` | `e2e/INSIGHT.md` |

If a session spans multiple modules, write to each relevant INSIGHT.md separately — knowledge of a module lives next to its code.

---

## Append procedure

1. Read the target INSIGHT.md
2. Locate the correct section header
3. Insert the new entry on the line immediately after the header (newest entries at top of section)
4. Write the file — the `<!-- append-only: correct with a dated note, never overwrite -->` marker at the top of the file must remain on line 1
5. Never modify or delete existing entries — a correction is a new dated entry that supersedes the old one

---

## Closing the loop

The skill only works if the write side (session end) connects to the read side (session start). Both halves are required.

### Write side — end of session

After appending all entries, output a brief confirmation:

```
✓ engineering-insights written
  → reviewer-core/INSIGHT.md  [What Doesn't Work] groundFindings() bypass persists hallucinated refs
  → server/src/modules/reviews/INSIGHT.md  [Recurring Errors & Fixes] run-executor.ts score recompute
  Next session: read these files before starting work.
```

This tells the user what was captured and which files to read next time — not just "done".

### Read side — start of next session

Every CLAUDE.md that has a sibling INSIGHT.md carries this Session Protocol. Claude must follow it at the start of any session in that module:

1. **Read** the module's `INSIGHT.md` before touching any code
2. **Confirm aloud:** *"I've read INSIGHT.md. The top 3 points relevant to this task are: …"*
3. **Apply** — treat entries as high-confidence guidance unless the current code contradicts them

This forced confirmation is not optional — it is what converts file content into actual applied knowledge rather than passively loaded text. Without it, the file exists but the loop is not closed.

### Why both halves are required

Write without read: knowledge is captured but never applied — the agent repeats the same mistakes.  
Read without write: the file stays empty — the agent starts fresh every session.  
Both together: each session adds signal; each session starts with that signal already loaded. This is the compounding effect.

### L06 note

Manual invocation at session end is unreliable — if it requires a human trigger, it won't happen consistently enough to compound. A Stop hook (L06) will automate the write side. Until then, run `/engineering-insights` explicitly at the end of every qualifying session.

---

## Maintenance rules (apply monthly)

- **Prune:** remove entries whose constraint no longer exists (bug is fixed, library was replaced). Note the removal with a dated entry in Session Notes.
- **Cap:** ~200 entries per file is the signal-to-noise limit. Above it, split into domain sub-files (e.g. `LEARNINGS-indexing.md`) and add a pointer in the main file.
- **Decisions:** never prune — decisions are a permanent record.
- **Conflict:** if two entries contradict each other, add a dated resolution entry in the same section and mark the older one superseded with `~~strikethrough~~`.
