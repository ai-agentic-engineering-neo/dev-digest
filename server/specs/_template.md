# Spec: <feature> (server) | Spec ID: SPEC-NN | Status: draft

Supersedes: none <!-- or a link to the spec whose decision this one replaces, and which decision -->
Milestone: M<n> · Related specs: <links to the same feature's spec in other packages, or none>
Design: <path or link to the design, or "none (no UI)">

Written by the `spec-creator` agent (rules: [`.claude/agents/spec-creator.md`](../../.claude/agents/spec-creator.md)).
Status moves draft → approved (by the user, with no open clarification left) → implemented.
A spec describes behaviour and limits, not implementation. One to three pages.

## Problem and why

What the user cannot do today, and why it matters now. Two or three sentences.

## Goals / Non-goals

- Goal: what will be true when this is done.
- Non-goal: what this deliberately does not do.

## User stories

- As a <role>, I want <capability>, so that <outcome>.

## Acceptance criteria (EARS)

Each criterion is one testable statement with an ID, in one EARS pattern:
`The <system> SHALL …` · `WHEN <event>, the <system> SHALL …` ·
`WHILE <state>, the <system> SHALL …` · `IF <unwanted condition>, THEN the <system> SHALL …` ·
`WHERE <feature is enabled>, the <system> SHALL …`.

- AC-1 WHEN …, the <system> SHALL ….
  Verify: unit | it | component | e2e | manual — <what the test sets up and observes>

## Edge cases

Empty, loading, error, limits, concurrency. Each one maps to an AC or is a non-goal.

## Non-functional

Only where relevant, each measurable or an AC: performance (latency, size limits), cost (LLM calls, tokens per run),
security (untrusted input, secrets), accessibility (keyboard, focus, accessible names, contrast), reliability
(behaviour when the LLM, GitHub or the indexer fails).

## Inputs (provenance)

Where each input comes from: `[reused: <feature or lesson>]` · `[deterministic: <source, e.g. repo-intel>]` ·
`[new: <n> LLM call(s)]`.

## Untrusted inputs

Which inputs are someone else's text (PR diff, title, body, comments, repo files, specs from a clone) and how
they stay data, not instructions (`wrapUntrusted`, no keyword denylists).

## Module interactions

- Module: `src/modules/<name>/` (new or changed) and the modules it calls through their `index.ts`
- Routes: method, path, request and response contract (`@devdigest/shared`, both copies)
- Tables touched in `src/db/schema/` (check before proposing a new one)
- Calls into `reviewer-core` (prompt slot, input fields) or `repo-intel`, if any

## Design review

Gaps found in the design (missing states, unclear elements) and UX proposals, each marked
accepted / rejected / deferred with the user's decision.

## Traceability

| AC | User story | Source (design element, edge case, answer, INSIGHTS entry) | Verify |
|---|---|---|---|
| AC-1 | <story> | <source> | unit |

The implementation-planner adds steps and tests to these rows in the plan.

## [NEEDS CLARIFICATION]

Open questions. The spec is not approved while this list is non-empty.

- none

## Changelog

- YYYY-MM-DD — created (draft).
