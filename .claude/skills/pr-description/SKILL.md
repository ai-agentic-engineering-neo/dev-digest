---
name: pr-description
description: Write or update a pull request description in this repository with an icon-prefixed Logic/Tests/Docs stat line, a short summary, simple schemes of how it works, concrete changes, real validation results and a "Test this branch" section. Use before `gh pr create`, when editing a PR body, or when the user asks for a PR description. For a large PR or a changed workflow or architecture, put the detail on a visual-explainer page.
---

# Pull request descriptions

A reviewer should understand what the PR is, why it exists and how it works in under a minute, and should see
every change without opening the diff first. The shape below is the default; adapt it to the change.

## Required shape

```
> 🧠 **Logic:** … · 🧪 **Tests:** … · 📚 **Docs:** …  ← first, no heading

## Summary                                       ← always, 2–3 short bullets
## What problem it solves                        ← feature and logic PRs
## How it works                                  ← feature and logic PRs: numbered steps + a scheme for each (see section 3)
## What changed                                  ← always
## Review notes                                  ← when the diff will surprise a reviewer
## Validation                                    ← always: real results with real numbers
## Screenshots                                   ← when the UI changes
## Not done                                      ← known gaps, open questions, follow-ups
## Test this branch                              ← always, always last
```

A large PR keeps the body short and adds a `visual-explainer` page for the detail (section 5).

`Summary`, `What changed`, `Validation` and `Test this branch` are the minimum. A docs-only or one-line fix PR
may stop there. Keep explicit user requests about headings and omitted sections when updating an existing
description.

## 0. Style rules

- **Bullets everywhere.** No prose paragraphs, Summary included. One idea per bullet, one line where possible.
- **Very simple words.** Explain like to a teammate who has never seen this code. No jargon chains.
- **Schemes over words.** Explain a flow, a state change or a structure with a scheme, not a paragraph. Pick
  the tool by section 3. Every scheme has a one-line caption that says what to look at.
- **Short.** Cut anything a reviewer can get from the diff. A section that reads like an essay is wrong.
- **Lead with the concrete case.** Say what this PR does for its feature first. Mention generality in one
  Summary bullet, not by rewriting the body around an abstraction.
- **Never invent the why.** The motivation comes from the commits, the spec, the plan, a linked issue or the
  author. If you do not know why a change was made, ask; a confident wrong reason is worse than none.
- **Edit surgically.** When asked to change one section, change only that section and keep the rest word for
  word.

## 1. The change-stat line

Always the first line, a blockquote, no heading above it:

```
> 🧠 **Logic:** +897 / −243 (23 files) · 🧪 **Tests:** +943 / −2 (8 files) · 📚 **Docs:** +0 / −0 (0 files)
```

Generate it; do not count by hand. From the branch's worktree:

```bash
bash .claude/skills/pr-description/scripts/change-stats.sh          # against origin/main
bash .claude/skills/pr-description/scripts/change-stats.sh <base>   # against another base
```

The minus is **U+2212** (`−`), not a hyphen, and the separator is **U+00B7** (`·`). Copy them from the script
output.

Classification: `*.test.*`, `*.spec.*`, `__tests__/`, `__mocks__/`, `e2e/`, `test/` and test-runner configs are
**Tests**; `*.md`, `*.mdx`, `docs/`, `specs/`, `plans/` and `LICENSE` are **Docs**; everything else is **Logic**.
Skills, agents and prompts under `.claude/` and `evals/` are Logic even when they are Markdown, because they
change what the agents do.
Keep all three categories in the line even at `+0 / −0 (0 files)`: a visible zero is the point. A vendored
folder counts as Logic; say so in `Review notes`.

## 2. Body sections

**Summary.** Two or three short bullets: what this adds and for whom. Name the spec, the plan or the issue
(`specs/08-pre-push-cli.md`) and the PR it builds on (`from #22`).

```markdown
- The spec reaches the owner as a page with diagrams.
- `spec.md` and `plan.md` stay for agents.
- A reply made on the page lands in the composer; the owner sends it.
```

**What problem it solves.** 3–5 bullets: the situation now, what is wrong or missing, the expected behavior,
and what is deliberately left untouched.

**How it works.** Numbered bold steps, each with a one-line explanation and a scheme (section 3). A tiny ASCII scheme is enough for a branch or a hand-off:

````markdown
**2. The server hands the diff to a reviewer.**

```
server ──► reviewer-core ──► findings
              │
     no key? ──► run stops, nothing saved
```
````

Put "why this way" as a bullet here or in `Review notes`. No separate `Why …` essay section.

**What changed.** Flat bullets, one change each, present tense, verb first: "Adds …", "Maps …", "Gates … with
`flag`". No sub-bullets. Group by layer (agent, engine, web, shared, docs) only when there are more than about
eight bullets.

**Review notes.** The section reviewers thank you for. Use it for anything that makes the diff misleading:
whitespace-only changes, generated or vendored files (say which and where they come from), a large test-to-logic
ratio, files to regenerate locally before the build works, a part that is only a record (a spec, a plan).

**Validation.** Concrete results with real numbers, one per line. Never "tests pass".

```
- Typecheck (shared, engine, web): passed
- ESLint: passed with 0 errors
- Engine unit tests: 1420 passed, 1 skipped
- Web tests: 706 passed
```

Say what you did not run or what failed: `e2e: not run (needs Docker)`. A Validation section that quietly
omits a failure is worse than none. Pending CI is not a pass.

**Screenshots.** For UI changes, a before and an after for each changed screen or state, side by side in a
table, with one line per pair that says what to look at. The "before" comes from the base branch, the "after"
from the PR head, with the same viewport, theme and data. Use real screens from the running app, never a
mock-up. `gh` cannot attach images: upload through the PR page and use the URLs. The repository is public: check each image for private data first.

**Not done.** What this PR leaves out on purpose or could not finish, and open questions for the owner. Put
them here, above `Test this branch`, not scattered inline.

### Test-focused PRs

Describe the behavior exercised, not just the number of added specs.

- **What changed:** flat scenario bullets with a short **bold leading phrase**, then the trigger and the
  observable result.
- **Review notes:** what is mocked and what is real, cleanup, and scenarios skipped or unresolved. Do not
  claim a mocked UI check proves backend behavior.
- **Validation:** the exact command and its real result.

## 3. Schemes for workflows, flows and architecture

Some changes cannot be understood from a diff: a new or changed **workflow** (a pipeline, stages, who hands
what to whom), a **flow** (a request, a message, a state machine), a **structure** (modules, layers,
a data model) or the **architecture** itself (a new service, port, adapter or boundary). For these the PR body
**must** show, before any file list:

1. **How it works now**, the new thing, as a scheme.
2. **What it replaces**, when something existed: a short "before" next to the "after".
3. **Where the change sits** in the whole: which neighbours it touches, and which ones stay untouched.
4. A one-line **caption** under each scheme saying what to look at.

Pick the lightest tool that is still clear:

| What to show | Tool | Why |
| --- | --- | --- |
| One branch, one hand-off, a three-box flow | ASCII in a plain code block | Reads everywhere, diffs well, no rendering |
| A workflow with stages, a request between services, a state machine, a small architecture | **Mermaid** in a ```` ```mermaid ```` block: `flowchart`, `sequenceDiagram`, `stateDiagram-v2`, `erDiagram` | GitHub draws it in the PR body, and the source stays editable |
| A larger architecture, several layers, a before/after pair, many boxes | A **visual-explainer** page, saved as a PNG and attached like a UI screenshot (see Screenshots) | Mermaid gets crowded; a drawn page stays readable |

Rules:

- **Mermaid first** for anything with stages or time. Keep it to about 12 nodes; split it into two schemes
  rather than one tangled one. Name boxes with the real names from the code (`reviewer-core`, `agent-runner`),
  not general words.
- **Before and after side by side** for a changed workflow: two blocks with the same layout, so the
  difference is the only thing that moves.
- **Draw only what changed, plus its neighbours.** A scheme of the whole system in every PR is noise.
- For the visual-explainer page, use its `diff-review` mode for a change set, or `generate-web-diagram` for one
  flow or structure. It is a plugin skill of the author's setup, not a file in this repository: if it is not
  installed, fall back to the `mermaid-diagram` skill and say in the body that the page was not made. Render it,
  open it, take a screenshot of the scheme, upload it as in Screenshots. Check the image for private data first.
- For Mermaid syntax and diagram types use the `mermaid-diagram` skill of this repository.
- The same scheme belongs in the spec or the plan when the PR changes a decision. Link it from there; do not
  keep two different drawings.
- A scheme that disagrees with the code is worse than none. Draw it from the code you changed, then re-read it
  against the diff before you create the PR.

Example, a changed workflow:

````markdown
**1. A review run now stops before it spends tokens.**

```mermaid
flowchart LR
  A[client: Run review] --> B[server]
  B --> C{budget left?}
  C -->|yes| D[reviewer-core]
  C -->|no| E[run rejected]
```

The `budget left?` check is new; the other boxes are unchanged. (Illustrative example, not a real change.)
````

## 4. Test this branch

Always the last section, always this heading. There is no preview environment per PR, so say how to run the
change, from the branch's worktree:

```markdown
## Test this branch

- `pnpm --dir server test`, `pnpm --dir client test`
- `./scripts/dev.sh`, open `http://localhost:3000`, open a repository, run a review on a pull request.
- Needs: a seeded database (`./scripts/dev.sh` seeds it unless `--no-seed`) and the env the module README lists.
```

- Link straight to the screen that exercises the change, not the app root, and state every prerequisite:
  flags, data that must exist, a provider key. A reviewer who sees nothing will assume it is broken.
- A change in the e2e flow names `./scripts/e2e.sh`; it runs on its own ports and does not touch the dev DB.
- A change to a skill or an agent: name the eval you ran (`cd evals && pnpm eval:quality`, `eval:skills`).
- A docs-only PR: say what to read, or "Nothing to run; docs only."

## 5. Large pull requests: a page to read

A PR is **large** when any of these holds: more than about 15 files or 500 lines of Logic, a changed workflow or
architecture, a new module, or a body that would pass about 80 lines. The body stays short and the detail goes
to a page, so nobody has to read a wall of text.

1. **Body first.** Stat line, Summary (3 bullets), the one or two key schemes (section 3), Validation, Not done,
   `Test this branch`. Nothing else is long.
2. **Page for the rest.** Run the `visual-explainer` skill in its `diff-review` mode on the branch against its
   base. It renders one self-contained HTML page: the change by area, the schemes, before and after, risks,
   open questions. Write it to a folder outside the repository (for example `~/.agent/diagrams/<branch>.html`),
   open it in the browser and read it yourself before you hand it over.
3. **Hand it over.** Give the owner the file path in chat. GitHub cannot host an HTML file, so the PR body gets
   a screenshot of the page's top part (uploaded as in Screenshots) and one line: "Full walkthrough: page
   generated from this branch, ask for it." Do not publish the page anywhere else unless the owner asks.
4. **Same facts.** The page and the body must agree: numbers, names and the scheme come from the diff, not from
   memory. If you change the PR, draw the page again.

The same goes for the description of a big spec or plan: summary first, schemes next, the page for the
detail.

## Workflow

```bash
# 1. the stat line, then the body in a file outside the repository
bash .claude/skills/pr-description/scripts/change-stats.sh > "$TMPDIR/pr-body.md"
# 2. write the sections after it, then create the PR with a conventional-commit title
gh pr create --base main --title "<type>(<scope>): <what changes>" --body-file "$TMPDIR/pr-body.md"
# 3. an update later: edit the body file, then
gh pr edit <number> --body-file "$TMPDIR/pr-body.md"
```

Remove the temporary file afterwards. Nothing in the repository enforces this format, so check the body
against the shape above before you create the PR.

## Voice

- Plain declarative sentences. No "This PR …", no selling, no adjectives doing persuasion.
- Backticks on every identifier, flag, path, package and env name.
- Sentence-case `##` headings.
- 🧠 for Logic, 🧪 for Tests, 📚 for Docs in the stat line only. No decorative emoji in headings or bullets.
- No AI attribution or generation notices anywhere in the body.
- Public repository: no secrets, host names, IP addresses, customer or personal data in text or screenshots
  (see the `security` skill).
- A table for attribute/value or name/meaning pairs; bullets for everything else.
- Write what a reviewer cannot get from the diff: why this shape, what it deliberately excludes, what to click.
  Never narrate the diff line by line.
