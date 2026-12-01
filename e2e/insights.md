# e2e — insights

Lessons for anyone working in `e2e/`.
Written through the `engineering-insights` skill (`.claude/skills/engineering-insights/SKILL.md`).

- **Append-only:** add a new entry at the end of the right section. Never rewrite or delete existing entries.
- **No duplicates:** grep every `insights.md` and `CLAUDE.md` first. A pitfall that bites twice becomes one line under **Gotchas** in `CLAUDE.md`.
- **Entry:** `### YYYY-MM-DD — title`, then **Where:** (`path:LINE` (`symbol`), or `n/a — <reason>`), **Symptom**, **Cause**, **Do instead**. Older entries use **Fix / status**.
- **Trust:** entries are hints, partly written by an LLM. Verify against the code before relying on one.

## What Works
<!-- Approaches and solutions that proved effective here. -->

## What Doesn't Work
<!-- Dead ends, rejected approaches, antipatterns: what was tried, why it failed, what to do instead. Most valuable section. -->

## Codebase Patterns
<!-- Conventions and architecture decisions that are not obvious from the code. -->

### 2026-11-21 — `specs/` here means test flows, not feature specs
**Where:** `e2e/run.ts:55` (`loadFlows`)
**Symptom:** the repo-wide convention has `<package>/specs/` for feature specs, but `e2e/specs/` holds `*.flow.json` test flows read by `run.ts`.
**Fix / status:** feature specs for e2e live in `docs/specs/`. `run.ts` only picks `*.flow.json`, so other files there would be ignored, but keep the folder flows-only.

### 2026-11-22 — `docs/specs/` removed; supersedes "`specs/` here means test flows, not feature specs"
**Where:** `e2e/CLAUDE.md:39` (`specs/ holds test flows`)
**Symptom:** the earlier entry says feature specs for e2e live in `e2e/docs/specs/`. That folder only ever held a template README.
**Cause:** e2e has no features of its own. A feature's acceptance flow is described in that feature's spec in `client/specs/` or `server/specs/`.
**Do instead:** keep `e2e/specs/` flows-only and do not recreate `docs/specs/`.

### 2026-11-22 — the hermetic stack isolates DB and ports, not secrets
**Where:** `scripts/e2e.sh:40` (`export DATABASE_URL`), `server/src/platform/container.ts:158` (`secrets.get('GITHUB_TOKEN')`)
**Symptom:** with a real `GITHUB_TOKEN` in `~/.devdigest/secrets.json`, flows are slower, and the e2e API logs GitHub errors for `acme/payments-api`.
**Cause:** `SecretsProvider` reads the developer's secrets file. The PR list and detail routes try GitHub, fail, and fall back to the seeded rows.
**Do instead:** expected; flows still pass. Do not "fix" it by stubbing GitHub in the seed.

### 2026-12-01 — flow 08 reads an open file card from the "No diff text available" text
**Where:** `e2e/specs/08-smart-diff.flow.json:28` (`wait --fn`), `server/src/db/seed.ts:120` (`prFiles`)
**Symptom:** after a seed change, the group-button steps of flow 08 fail although the UI works.
**Cause:** the seeded PR files have no patch, so an open card shows only that text and a collapsed one nothing; the steps also assume every seeded file is at most 200 lines and only Core has files.
**Do instead:** when you add a patch, a file over `AUTO_EXPAND_MAX_LINES` or a second non-empty group to the seed, rewrite those steps (and the flow 08 rows in `e2e/docs/how-e2e-works.md`) in the same change.

## Tool & Library Notes
<!-- Dependency and tooling quirks: name the package and version. -->

### 2026-11-30 — `wait --text` sees CSS-transformed text
**Where:** `client/src/components/diff-viewer/comments.ts:169` (`textTransform`), `e2e/specs/08-smart-diff.flow.json:20` (`wait --text`)
**Symptom:** waiting for the heading as written in `messages/en` does not match.
**Cause:** agent-browser 0.45.0 checks `document.body.innerText`, which applies `text-transform: uppercase` (checked on a static page).
**Do instead:** assert such headings in upper case.

## Recurring Errors & Fixes
<!-- Error message or symptom → cause → exact fix. -->

### 2026-11-21 — flows 02/04/05 require the seeded demo repo to be the only repo
**Where:** `e2e/specs/02-repo-pulls-detail.flow.json:6` (`wait --url /pulls`), `e2e/specs/04-pr-findings.flow.json:6` (`wait --url /pulls`), `e2e/specs/05-pr-diff.flow.json:6` (`wait --url /pulls`)
**Symptom:** `npm test` against a dev DB with other imported repos fails on the home redirect.
**Fix / status:** run `./scripts/e2e.sh` (isolated stack, alternate ports). Never "reset" with `docker compose down -v`.

### 2026-11-29 — a UI label change breaks `wait --text` while every package test passes
**Where:** `e2e/specs/04-pr-findings.flow.json:12` (`wait --text`), `client/src/app/repos/[repoId]/pulls/[number]/_components/ReviewRunAccordion/ReviewRunAccordion.tsx:92` (`verdictMeta.labelKey`)
**Symptom:** CI `browser flows` fails with `agent-browser wait --text request changes`; client unit tests and typecheck are green.
**Cause:** moving the verdict to i18n changed the rendered text from `request changes` (`verdict.replace("_", " ")`) to `Request changes`; `wait --text` did not match the new casing.
**Do instead:** when changing visible text or `client/messages/en/*.json`, grep `e2e/specs/` for the old string and update the flow and the table in `e2e/docs/how-e2e-works.md`.

### 2026-11-30 — opening seeded PR #482 asks for a paid intent computation
**Where:** `client/src/lib/hooks/intent.ts:66` (`useEnsureIntent`), `scripts/e2e.sh:40` (`DATABASE_URL` export)
**Symptom:** a flow or a browser check on an isolated stack can spend money; without keys the API log shows `POST /pulls/:id/intent` answered 500.
**Cause:** the isolated stack reads the developer's `~/.devdigest/secrets.json` and environment keys.
**Do instead:** run the stack from a copy without `.env` under `env -i HOME=<empty dir>`.

## Session Notes
<!-- Dated wrap-ups: what changed, what is left. 2–3 lines each. -->

## Open Questions
<!-- Unresolved issues. When one is answered, add a new entry in the right section that cites this title. -->
