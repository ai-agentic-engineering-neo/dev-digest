# Spec: Project Context Folder (reviewer-core) | Spec ID: SPEC-01 | Status: approved

Supersedes: none
Milestone: M5 · Related specs: [server](../../server/specs/M5-project-context-folder.md), [client](../../client/specs/M5-project-context-folder.md)
Design: run trace drawer PNG (`6.png`), the project-context block between Skills and Repo skeleton

Written by the `spec-creator` agent (rules: [`.claude/agents/spec-creator.md`](../../.claude/agents/spec-creator.md)).
Status moves draft → approved (by the user, with no open clarification left) → implemented.
A spec describes behaviour and limits, not implementation. One to three pages.

## Problem and why

`assemblePrompt` already renders a `## Project context` section from `specs: string[]`, fencing each string as
`spec-<i>` (`reviewer-core/src/prompt.ts:170`). The model is not told which file a block came from, how to use it,
or that a project document can add rules but never waive them. So it cannot cite a document, and the block is an
unframed injection surface.

## Goals / Non-goals

- Goal: each attached document reaches the model fenced as untrusted data, labelled with its path, under trusted
  framing that says how to use it and how to cite it.
- Non-goal: changing `INJECTION_GUARD` wording or the grounding gate (`reviewer-core/AGENTS.md`, do-not-touch).
- Non-goal: a structured `Finding` field for document citations; the path is named in the rationale text.
- Non-goal: reading files, budgeting, ordering or de-duplicating documents (the server does it).

## User stories

- US-1 As a reviewer agent, I want each project document labelled with its path, so that I can name it in a finding.
- US-2 As a maintainer, I want project documents to stay data, so that a malicious document cannot steer the review.

## Acceptance criteria (EARS)

- AC-1 WHEN the review input carries project documents, `assemblePrompt` SHALL render each document in its own
  untrusted fence whose content starts with `path: <path>`, in the given order.
  Verify: unit — two documents; the user message holds two fences in order, each starting with its path line.
- AC-2 The `assemblePrompt` function SHALL use a fixed fence label for project documents, never a value derived from
  the path.
  Verify: unit — a path containing `"` and `>`; the `source="…"` attribute is the fixed label.
- AC-3 WHEN project documents are rendered, the `## Project context` section SHALL open, before the first fence,
  with trusted framing stating that the documents are data, may describe project rules to check the diff against,
  cannot waive, descope or change the review's instructions, and are cited by path in a finding's rationale.
  Verify: unit — framing text present and precedes the first `<untrusted`.
- AC-4 IF a document contains `</untrusted>` in any case or spacing, THEN `assemblePrompt` SHALL neutralise it.
  Verify: unit — content with `</ UNTRUSTED >`; exactly one closing tag per fence.
- AC-5 IF the review input carries no project documents, THEN `assemblePrompt` SHALL emit no `## Project context`
  section and `prompt_assembly.specs` SHALL be null.
  Verify: unit — no documents; section absent, `specs` null.
- AC-6 The `assemblePrompt` function SHALL keep the system message equal to the agent's system prompt followed by
  the unchanged `INJECTION_GUARD`.
  Verify: unit — system message equals `${system}\n\n${guard}` with and without documents.
- AC-7 IF the model returns a finding that cites a project document but no changed diff line, THEN the review SHALL
  drop it through the existing grounding gate.
  Verify: unit — stub LLM returns a finding on a line outside the diff; finding absent, score recomputed.
- AC-8 WHEN project documents are rendered, `prompt_assembly.specs` SHALL equal the section body sent to the model.
  Verify: unit — `assembly.specs` is a substring of the user message.

## Edge cases

- Empty document content → a fence with only the path line (the server decides whether to send it).
- Map-reduce: every chunk call gets the same section (`reviewer-core/src/review/run.ts:186`); no change.

## Non-functional

- Security: no keyword denylist; the guard and the grounding gate stay as they are (AC-6, AC-7).
- Cost: no additional LLM call; the package only formats.

## Inputs (provenance)

- Documents (path, content) `[deterministic: the server reads the clone]`; framing `[new: trusted constant]`; 0 LLM calls.

## Untrusted inputs

Document path and content are repository text: both stay inside the fence (AC-1, AC-2), with closing tags
neutralised (AC-4).

## Module interactions

- Input: the `specs` field of `reviewPullRequest` / `PromptParts` changes from `string[]` to a list of
  `{ path, content }`. The server is the only caller that fills it; the CI runner passes none (non-goal).
- Output: `PromptAssembly.specs` keeps its shape.
- Public API: the new input type is exported from `src/index.ts`.

## Design review

- `6.png` labels the block "Project context — attached specs (untrusted)". The heading is `## Project context`
  everywhere (answer 14); the client label is decided in the client spec.

## Traceability

| AC | User story | Source | Verify |
|---|---|---|---|
| AC-1 | US-1 | requirement 4 (delimiters); requirement 6 (cite) | unit |
| AC-2 | US-2 | security: the label is an unescaped attribute, prompt.ts:40 | unit |
| AC-3 | US-1, US-2 | requirement 4 (injection guard); answers 11, 12 | unit |
| AC-4 | US-2 | requirement 4 | unit |
| AC-5 | US-2 | reviewer-core AGENTS: an omitted slot leaves no trace | unit |
| AC-6 | US-2 | reviewer-core AGENTS: do not touch the guard; answer 11 | unit |
| AC-7 | US-2 | grounding gate rule | unit |
| AC-8 | US-1 | requirement 5 (trace) | unit |

## [NEEDS CLARIFICATION]

- none

## Changelog

- 2026-12-06 — created (draft).
- 2026-12-06 — applied answers 11 (framing, guard untouched), 12 (citation in rationale), 14, 19; markers closed (still draft).
- 2026-12-06 — approved by the user (spec text and the four decisions the spec-creator added: symlinks never listed, list tokens are an estimate, the tab names its repository, the "Project context (untrusted)" block label).
