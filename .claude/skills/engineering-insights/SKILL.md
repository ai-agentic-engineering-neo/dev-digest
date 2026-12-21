---
name: engineering-insights
description: "Captures non-obvious engineering insights into the INSIGHTS.md of the module the work touched (client, server incl. repo-intel, reviewer-core, e2e). Use the moment you hit something a future agent would otherwise relearn — a gotcha, a working approach, a dead end, a codebase convention, a tool/library quirk, a recurring error and its fix, or an open question — and again at the end of a meaningful task, when the user says \"wrap up\" or \"retro\", or on /engineering-insights. Reads the file first, never duplicates, writes only specific file-grounded entries, append-only once an entry is on main."
---

# Engineering Insights

Turn what a session learned into entries the next session in the same module can act on without re-investigating.

- **Module** = one package directory: `client/`, `server/`, `reviewer-core/`, `e2e/`.
- **Entry** = one dated bullet in that module's `INSIGHTS.md`.

## Hard rules

1. **Append-only.** Add entries with an anchored `Edit`. Never use `Write` on an existing `INSIGHTS.md`. Never edit, reorder or delete an existing line — title, preamble, headings and comments included. Only exception: an entry that exists only on your current branch and isn't merged into `main` yet (wrap-up step 4).
2. **Read before writing.** Re-read the target file immediately before each edit; skip anything already covered.
3. **Specific or nothing.** If it's obvious from reading the code, or you can't name the file, the condition and the action — don't write it.
4. **No secrets.** Never put keys, tokens, `.env` values or personal data in an entry.
5. **Verify before writing.** Open the cited file and symbol and confirm the claim before appending. Entries are drafts; an unverified one is worse than none.

## When to run

| Moment | Action |
|---|---|
| Task start | Read the module's `INSIGHTS.md` and treat its entries as high-confidence guidance. |
| During the task | Something non-obvious just happened (a gotcha, an abandoned approach, a user correction) → capture it now, not later. |
| Task end (wrap-up) | After meaningful work — a problem solved, a decision made, a discovery (roughly 30+ min) → run the [wrap-up workflow](#wrap-up-workflow). Trivial edits and config tweaks → skip. |

## Where to write

| Work touched | Target |
|---|---|
| `client/` (`@devdigest/web`) | `client/INSIGHTS.md` |
| `server/` (`@devdigest/api`, incl. repo-intel in `src/modules/repo-intel/`) | `server/INSIGHTS.md` |
| `reviewer-core/` (`@devdigest/reviewer-core`) | `reviewer-core/INSIGHTS.md` |
| `e2e/` (`@devdigest/e2e`) | `e2e/INSIGHTS.md` |
| Several modules | each module gets only the part relevant to it |
| `vendor/shared` types | the module where the problem showed up |
| Root config, CI or `scripts/` only | not a module entry — if it's repo-wide and important, suggest an `AGENTS.md` line to the user instead |

Never write entries into this skill, `AGENTS.md`, `CLAUDE.md` or memory.

## Which section

| Section | Put here |
|---|---|
| What Works | an approach that proved itself in this module |
| What Doesn't Work | a dead end or antipattern **and what to do instead** — highest value, most often skipped |
| Codebase Patterns | a convention or design decision not visible from any single file |
| Tool & Library Notes | a dependency quirk, version gotcha or surprising default |
| Recurring Errors & Fixes | an error you'd hit again: symptom → cause → fix |
| Session Notes | a dated summary of a meaningful session |
| Open Questions | something unresolved — or an insight not yet specific enough to be an entry |

## Entry format

All sections except Session Notes — one bullet, added at the end of the section (after its comment and existing entries, before the next `##`):

```markdown
- **YYYY-MM-DD** — <condition or symptom> → <exact action>. Evidence: `path/to/file.ts` (`symbolName`).
```

Session Notes — one subheading per day; if today's already exists, add bullets under it:

```markdown
### YYYY-MM-DD
- <what was accomplished or decided, one line per point>
```

Evidence names a file and a symbol, not a line number — entries are never edited, and line numbers drift.

## Quality bar

Ask: *"Would a future agent, reading only this entry, know exactly what to do — and couldn't they learn it just by reading the code?"*

| ❌ Don't write | ✅ Write |
|---|---|
| "Promises can be tricky." | "`Promise.all()` on the ingest pipeline times out after 30 items → use `Promise.allSettled()` in batches of 10." |
| "Be careful with checkout state." | "Checkout cart state must live in `cartStore.ts` (Zustand) — 3 components share it; local state desyncs them." |
| "`@devdigest/shared` is duplicated, change both." | Nothing — root `AGENTS.md` already says it. Already documented → skip. |

The first two rows are illustrations from the MindStudio article, not facts about this repo.

## Wrap-up workflow

Copy this checklist and work through it:

```
- [ ] 1. Gate — was the work substantial?
- [ ] 2. Read each touched module's INSIGHTS.md
- [ ] 3. Draft ≤5 candidates, ranked by signal
- [ ] 4. Dedup and check for contradictions
- [ ] 5. Append with anchored Edits
- [ ] 6. Verify nothing was removed
- [ ] 7. Report in one line
```

1. **Gate.** No problem solved, decision made or non-obvious discovery → write nothing and stop.
2. **Read** each touched module's `INSIGHTS.md` in full.
3. **Draft ≤5 candidates**, highest signal first: user corrections, gotchas and dead ends, then patterns. Each candidate = target file + section + the exact line.
4. **Dedup.** Drop candidates already covered. If an old entry is now wrong, append a new one starting `Supersedes YYYY-MM-DD entry:` — leave the old one untouched. If the wrong entry is not yet on `main` (uncommitted, or only on an unmerged branch — check with `git show origin/main:<module>/INSIGHTS.md`), replace it instead of appending `Supersedes` — no session working from `main` has seen it.
5. **Append** the survivors without an approval prompt, per [Entry format](#entry-format). If a target file is missing, create it from [assets/insights-template.md](assets/insights-template.md) first.
6. **Verify.** Run `git diff --numstat -- '*/INSIGHTS.md'` — the second (deleted) column must be `0` for every file, except for not-yet-on-`main` entries you replaced in step 4. If not, restore the removed lines exactly before continuing.
7. **Report** in one line: what was written, to which file, what was skipped and why. List the new entries so the user can spot-check them before committing.

## Out of scope

- This skill never prunes — pruning is a human job, done about monthly.
- Drop fixed bugs, duplicates and entries never needed.
- Aim for ~30 entries per file.
