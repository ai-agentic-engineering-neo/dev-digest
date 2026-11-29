# e2e: Conventions flow

Status: implemented
Date: 2026-11-28

Behaviour, contracts and seed/schema detail are defined in the owner spec:
[server/specs/2026-11-28-conventions-extractor.md](../../../server/specs/2026-11-28-conventions-extractor.md).
UI details: [client/specs/2026-11-28-conventions-ui.md](../../../client/specs/2026-11-28-conventions-ui.md).
(Both are being written in parallel by sibling tasks in this batch and may not
exist on disk yet — link kept regardless, per their stated paths.)

## Size & risk
Medium+, per this package's `CLAUDE.md` triggers:
- **Size:** a new flow (`09-conventions.flow.json`).
- **Risk — seed data assumptions:** flows assume the seeded demo repo
  `acme/payments-api` is the only repo and that flow 08's agent-Skills-tab
  denominator (`3 of 12 enabled`) is stable. This change adds a seed step that
  must not touch skills/agents tables, and flow 09 itself asserts against
  flow 08's unchanged count as a cross-flow dependency — a second flow
  (02/04/05-style) now implicitly depends on seed content it doesn't directly
  read.

## Context & problem
The Conventions feature surfaces extracted coding-convention candidates for a
repo (rule + evidence + confidence), which a user accepts/rejects and can turn
into a skill. The real extraction path clones the repo and runs static
analysis — not available for the demo repo in this hermetic, read-only e2e
environment (the seeded `acme/payments-api` repo has `clonePath: null`; see
`server/src/db/seed.ts` lines 79–98, 93). So this flow exercises the
**seeded, pre-accepted-free, deterministic** path only: a scan + candidates
row inserted directly by the seed, never a live extraction, never a model
call.

The e2e suite is deterministic (no LLM, no model call), per `e2e/AGENTS.md`.

### Current-state notes (read before the server/client specs land)
- `server/src/db/schema/knowledge.ts` already defines a `conventions` table
  (`rule`, `evidencePath`, `evidenceSnippet`, `confidence`, `accepted: boolean`
  default `false`) — there is **no `status` enum** (`pending`/`accepted`/
  `rejected`) and **no `scans` table/entity** yet. The sibling server spec
  owns adding whatever schema is needed for "pending" status and a scan
  record; this e2e spec only assumes the seed ends up with one scan + three
  candidates in a pending-equivalent state for `acme/payments-api`.
- No `/conventions` page exists under `client/src/app` yet. A forward
  reference already exists in `client/src/components/app-shell/helpers.ts`'s
  `activeKeyFor` (`if (pathname.includes("/conventions")) return "conventions";`),
  but there's no sidebar nav entry or route rendering it yet — both are
  greenfield, owned by the client spec.
- `server/src/db/seed.ts` already seeds the demo repo `acme/payments-api`
  (and PR #482) idempotently by looking up `repos` on `(workspaceId,
  fullName)` before inserting (lines 80–98). The new conventions seed step
  reuses that **same existing repo row** — it is not a new repo.

## Goals & non-goals
Goals
- One read-only-ish flow (reads seeded data, performs two UI-only mutations —
  accept, then open/cancel a modal — that must not actually create anything)
  proving the Conventions page renders seeded candidates, accept updates the
  on-screen count, and the "Create skill" modal opens and can be dismissed.
- Confirm the new seed step does not disturb flow 08's `3 of 12 enabled` text
  (no skill or agent-skill link is added by this seed).

Non-goals
- No live extraction / no model call anywhere in this flow.
- No edit-rule, no reject, no actual skill creation (the flow only opens and
  cancels the "Create skill" modal) — per the approved plan.
- No assertion on the specific wording of individual candidate rules/evidence
  beyond what's needed to find "the first card" and its Accept control — the
  server spec owns exact seed content; keep this flow's text anchors (e.g.
  rule text) in step with whatever that spec/seed ultimately contains.

## Design
New `e2e/specs/09-conventions.flow.json` (next free number after the last
existing flow, `08-skills.flow.json` — confirmed by listing `e2e/specs/`;
it runs last, after 08).

Journey (four steps, from the approved plan):
1. Open `{BASE}/`, click the sidebar item "Conventions", wait for the first
   rule to render.
2. Click the first card's "Accept" control (must be above the fold — same
   constraint flow 08 already applies to its first-card click, since
   `agent-browser` cannot click an off-screen element); wait for text
   "1 of 3 accepted".
3. Click "Create skill"; wait for the modal heading "Create skill from
   conventions".
4. Click "Cancel".

Notes on step 1: every existing flow (01–08) navigates by `open` directly to
a URL rather than clicking a sidebar item — this flow is the first to click a
sidebar nav entry (per the approved plan). That nav entry doesn't exist in
the client yet (see current-state notes above), so the exact locator (`find
text "Conventions" click` vs. `find role link --name Conventions`) must be
confirmed against the client spec's actual implementation before the flow
JSON is written.

Locators/assertions, per this package's conventions (`e2e/AGENTS.md`):
deterministic only (`--url`, `--text`, `find role|text|label` — never the AI
`chat` command); `wait --text` / `wait --url` are the assertions. Follow flow
08's shape (`name`, `description`, `steps: [{ cmd, label }]`, optional
`assert.stdoutIncludes`) — see
[`e2e/specs/08-skills.flow.json`](../../specs/08-skills.flow.json) for the
exact JSON shape to mirror.

### Seed dependency
`server/src/db/seed.ts` (or a new `seed-conventions.ts`, mirroring the
`seed-skills.ts` / `seed-prompts.ts` pattern already used for skills and
agent prompts) must idempotently seed, for the existing `acme/payments-api`
repo:
- one scan record,
- three convention/design candidates in a pending (not yet accepted/rejected)
  state, with hand-written evidence (not derived from a real clone — the demo
  repo has `clonePath: null`, so this is a deliberate, explicit divergence
  from the real extraction flow, same as the rest of the seed's hand-written
  fixtures).

This step must plug in using the **same idempotency pattern already used by
other seed steps** in `seed.ts`: select-by-natural-key before insert (e.g.
the repo lookup at lines 80–98 selects on `(workspaceId, fullName)` before
inserting; the skills loop at lines 274–300 selects on `(workspaceId, name)`
before inserting a skill, then inserts its agent links with
`.onConflictDoNothing()`). The conventions seed step should select the
existing `acme/payments-api` repo row (already seeded above it in the file)
and select-or-insert its scan/candidates by an equivalent natural key (e.g.
repo + rule text, or repo + a seed-only marker), never a blind insert that
would duplicate rows on reseed.

Critically, **no skill is added by this seed step**, so flow 08's seeded
count stays `3 of 12 enabled` — unchanged. This flow (09) asserts that
assumption only indirectly, by running alongside 08 in the same suite; it
does not itself re-assert the `3 of 12` text.

## Affected packages & files
- New: `e2e/specs/09-conventions.flow.json`.
- This spec file + its `e2e/docs/specs/README.md` index row.
- Depends on (owned by sibling specs, not this task): `server/src/db/seed.ts`
  and/or a new `server/src/db/seed-conventions.ts`; `server/src/db/schema/knowledge.ts`
  schema additions; the client `/conventions` page and sidebar nav entry.
- No `run.ts` / `lib/assert.ts` change expected.
- CI path filters (`.github/workflows/e2e-web.yml`) should already cover
  `server/**`, `client/**`, and `e2e/**` — verify when the implementation
  lands, per this repo's cross-package gotcha about updating `paths:` filters.

## Risks & rollback
- **Seed drift breaks exact-text waits:** keep flow text ("1 of 3 accepted",
  "Create skill from conventions") identical to whatever the server/client
  specs finalize; update this flow and spec together if either changes.
- **Cross-flow coupling:** flow 09 implicitly depends on flow 08's `3 of 12
  enabled` text staying correct — if the conventions seed step is ever
  changed to also add a skill or agent-skill link, flow 08 (not 09) would be
  the one to break; call this out explicitly in the seed's code comments
  when implemented (mirroring the existing comment in `seed.ts` that already
  documents the `3 of 6` → current count).
  - If the sidebar-click or modal-open locators don't exist yet when this is
    implemented (client lands after e2e, or with different copy), flow 09
    will need its locators adjusted to match the actual client spec/UI, not
    this design spec's wording.
- **Determinism:** no clock, network, or model dependence; the flow performs
  only UI state changes the seed/mock layer must make idempotent-safe to
  repeat (accept toggles the first card's state and opens/cancels a modal —
  re-running the full suite from a fresh seed is unaffected either way).
- Rollback: delete the flow file; revert the seed step.

## Test plan
- `./scripts/e2e.sh` (hermetic, alternate ports, fresh seed): all flows
  01–09 pass, including 08 and 09 together.
- Confirm explicitly that flow 08 still reports `3 of 12 enabled` unchanged
  after the conventions seed step is added (no skill/agent-skill row added).
- Determinism: run the suite twice in a row (or run flow 09 twice) to
  confirm no clock/network dependence and that seed data (not live
  extraction) backs every assertion.

## Open questions
1. Exact locator for the sidebar "Conventions" entry (`find text` vs.
   `find role link --name`) — depends on how the client spec implements the
   nav item; confirm against that spec/implementation before writing the
   flow JSON.
2. Exact on-screen wording for the candidate count ("1 of 3 accepted") and
   the modal heading ("Create skill from conventions") are taken verbatim
   from the approved plan — confirm these match the client spec's final
   copy before writing the flow JSON, the same way flow 08's spec notes its
   text must match the seed exactly.
3. Should the "Accept" interaction in step 2 persist across a page reload
   within the flow, or is it only asserted in the same page load? Out of
   scope for this draft; the four-step plan only requires the in-page count
   update after step 2's click.
