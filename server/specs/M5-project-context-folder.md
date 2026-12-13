# Spec: Project Context Folder (server) | Spec ID: SPEC-01 | Status: approved

Supersedes: none
Superseded by: [SPEC-02](M5-project-context-page.md) (draft) — the non-goals "a standalone Project Context page" and "Used by N agents"
Milestone: M5 · Related specs: [client](../../client/specs/M5-project-context-folder.md), [reviewer-core](../../reviewer-core/specs/M5-project-context-folder.md)
Design: four PNGs (Project Context page, agent editor Context tab, skill editor Context tab, run trace drawer), session images `3.png`–`6.png`; analysed in the client spec

Written by the `spec-creator` agent (rules: [`.claude/agents/spec-creator.md`](../../.claude/agents/spec-creator.md)).
Status moves draft → approved (by the user, with no open clarification left) → implemented.
A spec describes behaviour and limits, not implementation. One to three pages.

## Problem and why

A reviewer agent sees the diff, skills and repo-intel context, but not the project's own documents (specs,
architecture notes, insights). It cannot check a PR against a written rule such as "module `api/` does not import
`db/` directly". The prompt slot exists (`PromptParts.specs`, `reviewer-core/src/prompt.ts:113`) and the trace has
`specs_read` (`server/src/vendor/shared/contracts/trace.ts:115`), but nothing lists documents, stores a selection
or fills the slot: the executor always writes `specs_read: []` (`server/src/modules/reviews/run-executor.ts:351`).

## Goals / Non-goals

- Goal: the server lists a repository's markdown documents under configurable globs, stores which documents an
  agent and a skill use for that repository (paths, not text), and injects them into each run as untrusted data
  with a per-document record in the trace.
- Non-goal: automatic selection of documents by PR content (a separate future feature).
- Non-goal: a standalone Project Context page; editing, creating or uploading documents; chunking or embedding
  them (`code_chunks.source` stays unused); a coverage score; "Used by N agents" (deferred).
- Non-goal: reading documents at the PR head commit; documents come from the clone's working tree (default branch
  as of the last sync).
- Non-goal: the CI agent-runner path (`source: 'ci'`).
- Non-goal: a new MCP tool; a review started through `devdigest_run_review` gets the context because it uses the
  same executor.

## User stories

- US-1 As a reviewer-agent author, I want to see the repository's specs, docs and insights with their size, so that
  I can pick the ones relevant to an agent.
- US-2 As an author, I want to attach documents to an agent or a skill, so that every run of that agent on that
  repository uses them.
- US-3 As a user reading a run, I want to see which documents were read, their token cost and which were left out,
  so that I can trust and debug the review.
- US-4 As a team, we want a reviewer to flag a PR that breaks a documented invariant and name the document.

## Acceptance criteria (EARS)

Reader

- AC-1 WHEN `GET /repos/:repoId/context` is called, the context route SHALL return every file of the repository's
  clone that matches a configured glob, at any depth, each with path (relative to the clone root), type, title,
  size in bytes and estimated tokens.
  Verify: unit — service over an in-memory file lister with `specs/a.md`, `docs/x/y/b.md`; both listed with all five fields.
- AC-2 The context route SHALL read its globs from a server environment variable and, when it is unset, use
  `**/{specs,docs,insights}/**/*.md` and `**/INSIGHTS.md`.
  Verify: unit — config without the variable: `docs/a.md`, `.devdigest/specs/b.md` and `server/INSIGHTS.md` listed, `src/a.md` not; config with `notes/**/*.md`: only `notes/` files listed.
- AC-3 The context route SHALL NOT list a file whose name does not end in `.md`.
  Verify: unit — `docs/a.txt`, `docs/b.mdx`, `docs/c.md`; only `c.md` listed.
- AC-4 The context route SHALL NOT list any file under a `node_modules`, `.git` or `vendor` directory at any depth.
  Verify: unit — `node_modules/x/docs/a.md`, `pkg/vendor/specs/b.md`; neither listed.
- AC-5 The context route SHALL set type `insight` for a file named `INSIGHTS.md`, and otherwise the type of the
  `specs`, `docs` or `insights` segment nearest to the file (`spec`, `doc`, `insight`); a file matched by a
  configured glob whose path has none of those segments gets type `doc`.
  Verify: unit — table: `docs/specs/a.md` → spec, `specs/docs/b.md` → doc, `server/INSIGHTS.md` → insight,
  `notes/a.md` (custom glob) → doc.
- AC-6 The context route SHALL set a document's title to its first level-1 heading (`# `), or to its file name when
  it has none.
  Verify: unit — one file with `# Invariants`, one without.
- AC-7 IF the repository has no clone, THEN the context route SHALL answer 200 with an empty list and reason
  `no_clone`.
  Verify: it — repo row with `clone_path` null; assert body.
- AC-8 IF a matching entry is a symbolic link or a file over 2 MB, THEN the context route SHALL NOT list it.
  Verify: unit — adapter on a temp dir with a symlinked file, a symlinked directory and an oversized file; none listed.
- AC-9 IF the repository has more than 1,000 matching documents, THEN the context route SHALL return the first
  1,000 by path and set `truncated: true`.
  Verify: unit — 1,001 fake files; 1,000 returned, `truncated: true`.
- AC-10 WHEN `GET /repos/:repoId/context/file?path=` names a listed document, the context route SHALL return its
  content.
  Verify: route — listed path answers 200 with content.
- AC-11 IF the `path` of `GET /repos/:repoId/context/file` is not a listed document, THEN the context route SHALL
  answer 404.
  Verify: route — `../../etc/passwd` and an unlisted `.md` path answer 404.

Attachment

- AC-12 WHEN a user saves an agent's or a skill's documents for a repository, the attachment route SHALL store the
  ordered list of paths for that owner and repository, and no document text.
  Verify: it — save two paths for repo A; `GET` for repo A returns them in order, for repo B returns none; no content column exists.
- AC-13 IF a saved path is absolute, contains `..` or a NUL byte, or is not in the repository's current listing,
  THEN the attachment route SHALL answer 400 `invalid_context_path` and store nothing.
  Verify: route — each bad path 400; DB unchanged.
- AC-14 WHEN an agent's documents change, the agents route SHALL bump the agent version and snapshot the documents
  in that version.
  Verify: it — save; a new `agent_versions` row holds the repo and ordered paths.
- AC-15 WHEN a skill's documents change, the skills route SHALL leave the skill version unchanged.
  Verify: it — save; `skills.version` and `skill_versions` unchanged.

Run

- AC-16 WHEN a run starts for an agent with effective documents for the PR's repository, the run executor SHALL read
  each from the clone working tree and pass them to the review in effective order.
  Verify: unit — executor with a fake reader; the review input carries path and content in order.
- AC-17 The run executor SHALL build the effective list from the agent's documents followed by the documents of
  each enabled skill link in link order, keeping the first occurrence of a path.
  Verify: unit — agent [a,b], skill [b,c], disabled link [d]; effective [a,b,c], `b` sourced to the agent.
- AC-18 IF an effective document is missing, unreadable, a symlink, outside the clone or over 2 MB at run time,
  THEN the run executor SHALL continue the run and record that document with status `missing`.
  Verify: unit — reader returns null for one path; run completes, entry `missing`.
- AC-19 IF the repository has no clone at run time, THEN the run executor SHALL continue the run and record every
  effective document with status `no_clone`.
  Verify: unit — repo without clone path; run completes, all entries `no_clone`.
- AC-20 IF the next document would push the run's project-context tokens over 8,000, THEN the run executor SHALL
  leave it out, record it with status `over_budget` and try the next one.
  Verify: unit — documents of 5,000, 4,000 and 2,000 tokens; first and third `read`, second `over_budget`.
- AC-21 The run trace SHALL list in `specs_read` every effective document as `{ path, source, tokens, status }`,
  where source is `agent` or the skill name and status is `read`, `missing`, `no_clone` or `over_budget`.
  Verify: unit — `buildRunTrace` parses a trace with one entry per status.
- AC-22 WHEN a run reads project context from a clone, the run trace SHALL record the clone's HEAD commit.
  Verify: unit — fake git returns `abc123`; trace holds it; null with no clone.
- AC-23 IF a stored trace has `specs_read` as a list of strings, THEN the trace route SHALL still return it.
  Verify: unit — `RunTrace.parse` of a pre-M5 trace with `["specs/a.md"]` succeeds.
- AC-24 WHEN the executor resolves project context, the run log SHALL contain one step line naming the number of
  documents read, their total tokens and the number left out.
  Verify: unit — log contains `Project context: 2 read, 317 tokens, 1 left out`.
- AC-25 The run executor SHALL make the same number of LLM calls with and without attached documents.
  Verify: unit — stub LLM call count equal for both runs.
- AC-26 IF an agent has no effective documents, THEN the run executor SHALL pass no project context and store
  `specs_read: []`.
  Verify: unit — prompt has no `## Project context`; `specs_read` empty.
- AC-27 WHEN a Security or Architecture reviewer has `docs/architecture/invariants.md` ("`api/` does not import
  `db/` directly") attached and reviews a PR where a file under `api/` imports `db/`, the review SHALL contain a
  finding on that import line whose rationale names `docs/architecture/invariants.md`.
  Verify: manual — needs a real model (e2e runs without an LLM); fixture repo and PR, run twice, record the outcome in the plan.

## Edge cases

- No clone, clone not yet created, API run from a worktree without `server/clones` (server INSIGHTS 2026-11-28) → AC-7, AC-19.
- Stale clone: documents are read as of the last sync of the default branch → AC-16, AC-22; PR-head reading is a non-goal.
- A PR that edits an attached document: the review sees the clone's version, not the PR's → AC-16 (accepted, answer 2).
- File deleted or renamed after attaching → AC-18; the editor shows it as missing (client AC-12).
- Symlink, `..`, absolute path, NUL → AC-8, AC-11, AC-13, AC-18.
- Many documents → AC-9; a large document → AC-8, AC-20.
- Same document attached by agent and skill → AC-17.
- Map-reduce repeats the whole prompt per chunk (`reviewer-core/src/review/run.ts:186`) → cost note below.
- Concurrent edits of one agent's documents: last write wins, each write a version (AC-14).

## Non-functional

- Performance: `GET /repos/:repoId/context` answers within 2 s on a clone of 10,000 files. The list's `tokens` is an
  estimate (exact count, `ceil(chars/4)` or a cache is the plan's choice within that limit); the trace's `tokens`
  is counted with the same counter as `skills_tokens` (`server/src/adapters/tokenizer/index.ts:18`).
- Cost: zero extra LLM calls (AC-25); at most 8,000 project-context tokens per prompt (AC-20); with map-reduce the
  context is sent once per chunk, so tokens = context × chunks.
- Security: paths validated at save (AC-13) and read with realpath containment (`server/src/platform/contained-read.ts:18`,
  2 MiB cap, null on refusal) at preview and run time (AC-11, AC-18); symlinks never listed (AC-8).
- Reliability: no reader failure fails a run (AC-18, AC-19).

## Inputs (provenance)

- Document list, size, title, type `[deterministic: own directory walk of the clone + configured globs]` — repo-intel's
  `walkClone` cannot be reused (code files only, not exported, `pipeline/**` do-not-touch: `server/src/modules/repo-intel/pipeline/walk.ts:55`).
- Token counts `[reused: TokenCounter, as for skills_tokens in M2 Skills]`.
- Document text at run time `[deterministic: clone working tree]`; clone commit `[deterministic: git]`.
- Effective skill order `[reused: SkillsService.effectiveSkills, M2 Skills]`.
- Finding that cites the document `[reused: the existing review LLM call; new: 0 LLM calls]`.

## Untrusted inputs

Document paths, titles and contents come from the imported repository: anyone who can merge to it controls them.
Contents reach the prompt only inside `wrapUntrusted` fences, with the path inside the fence and never in the fence
label (the label is an unescaped attribute, `reviewer-core/src/prompt.ts:40`). No keyword denylist. Details in the
reviewer-core spec.

## Module interactions

- A new module owns the reader (list, read and preview documents of a repository's clone); it gets the clone path
  through the repos module's port. A missing clone degrades (empty list, `no_clone`), as intent does
  (`server/src/modules/intent/service.ts:324`), rather than throwing as conventions does.
- Agents and skills modules each persist their own attachments, keyed by owner, repository and path, with order
  (a new table per owner; none exists in `server/src/db/schema/`).
- The reviews run executor gets effective documents through ports (agent attachments, `effectiveSkills` order,
  skill attachments, the reader) and fills the `specs` input of `reviewPullRequest`.
- Routes (contracts in both `@devdigest/shared` copies): `GET /repos/:repoId/context`,
  `GET /repos/:repoId/context/file?path=`, `GET|PUT /agents/:id/context?repoId=`, `GET|PUT /skills/:id/context?repoId=`.
  The placeholder `SpecFile` and `IndexStatus` contracts (`server/src/vendor/shared/contracts/platform.ts:279`) are replaced.
- Contract change: `RunTrace.specs_read` becomes a list of objects that also accepts the old string list, plus a
  nullable clone-commit field (both copies; they are identical today). The trace is one JSON document, so no
  migration. Every trace writer (executor success and failure paths, trace builder, seed) and the client drawer
  move to the new shape.

```mermaid
sequenceDiagram
  participant Ex as Run executor
  participant Ag as Agents/Skills
  participant PC as Project context
  participant RC as reviewer-core
  Ex->>Ag: attached paths for the PR's repo + enabled skill links
  Ex->>PC: read paths from clone
  PC-->>Ex: content, or missing / no_clone; HEAD commit
  Ex->>RC: reviewPullRequest({ specs: [{path, content}] })
  RC-->>Ex: review + prompt assembly
  Ex->>Ex: trace specs_read + commit
```

## Design review

Full table in the client spec. Server-relevant decisions: `.devdigest/specs/` is not a special root, the default
glob types it as `spec` (answer 5); chunks and coverage are a non-goal (answer 13); "Used by N agents" is deferred
(answer 21); explicit order accepted (answer 7).

## Traceability

| AC | User story | Source | Verify |
|---|---|---|---|
| AC-1 | US-1 | requirement 2 | unit |
| AC-2 | US-1 | requirement 2; answers 3, 5 | unit |
| AC-3 | US-1 | requirement 2; tech expectation | unit |
| AC-4 | US-1 | answer 5 | unit |
| AC-5 | US-1 | requirement 2; answers 5, 6 | unit |
| AC-6 | US-1 | requirement 2; answer 22 | unit |
| AC-7 | US-1 | edge: no clone | it |
| AC-8 | US-1 | security; research 1 (walk never follows symlinks) | unit |
| AC-9 | US-1 | answer 23 | unit |
| AC-10 | US-1 | `4.png` Preview | route |
| AC-11 | US-1 | security: path traversal | route |
| AC-12 | US-2 | requirement 4; answer 1 | it |
| AC-13 | US-2 | security: path traversal | route |
| AC-14 | US-2 | answer 9; server INSIGHTS 2026-11-28 (M2 link versions) | it |
| AC-15 | US-2 | answer 9 | it |
| AC-16 | US-2 | requirement 4; answer 2 | unit |
| AC-17 | US-2 | `5.png` "inherits"; answer 8 | unit |
| AC-18 | US-3 | requirement 4 | unit |
| AC-19 | US-3 | edge: no clone | unit |
| AC-20 | US-3 | answer 4 | unit |
| AC-21 | US-3 | requirement 5; `6.png`; answer 10 | unit |
| AC-22 | US-3 | answer 17 | unit |
| AC-23 | US-3 | answer 10; edge: old traces | unit |
| AC-24 | US-3 | requirement 5 (step) | unit |
| AC-25 | US-3 | requirement 5 | unit |
| AC-26 | US-2 | reviewer-core rule: an omitted slot leaves no trace | unit |
| AC-27 | US-4 | requirement 6 | manual |

## [NEEDS CLARIFICATION]

- none

## Changelog

- 2026-12-06 — created (draft).
- 2026-12-06 — applied the user's answers to Q1–Q23 and the research reports: per-repo attachments, env globs with
  `**/INSIGHTS.md`, exclusions, symlinks never listed, 8,000-token budget, clone commit in the trace, agent-only
  versioning, `specs_read` objects; removed the stale "contract copies drift" note; all markers closed (still draft).
- 2026-12-06 — approved by the user (spec text and the four decisions the spec-creator added: symlinks never listed, list tokens are an estimate, the tab names its repository, the "Project context (untrusted)" block label).
- 2026-12-06 — AC-5 completed: a file matched by a custom glob with no `specs` / `docs` / `insights` segment is type
  `doc` (gap found by the implementation-planner; fix approved by the user, status stays approved).
- 2026-12-06 — added the `Superseded by: SPEC-02` pointer (Project Context page lifts the standalone-page and
  "Used by N agents" non-goals; editing stays a non-goal); no AC of this spec changed.
