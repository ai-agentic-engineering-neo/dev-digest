# Semver Discipline — worked examples

Three fixtures showing the classifier in action: under-signalled MAJOR, a `feat:` PR that forgot its MINOR bump, and a correctly classified PR for calibration.

---

## Fixture 1 — reviewer-core MAJOR shipped as PATCH on `server/` (`CRITICAL`)

### Diff summary
- `reviewer-core/src/index.ts` — `groundingSummary` export removed (previous PR flagged CRITICAL by `breaking-change`)
- `server/src/modules/reviews/run-executor.ts` — now destructures `grounding` from `reviewPullRequest`'s outcome instead of calling `groundingSummary(…)`
- `server/package.json` — `"version": "0.4.0"` → `"0.4.1"` (PATCH)
- `reviewer-core/package.json` — unchanged, still `"0.3.2"`
- No `CHANGELOG.md` entries

### Classifier output
```
Classification
- reviewer-core : MAJOR  (export dropped, consumer in server/ had to migrate)
- server        : MAJOR  (inherits reviewer-core MAJOR; consumer surface still changed)
- client        : NO-BUMP
- e2e           : NO-BUMP
```

### Findings
```
CRITICAL · reviewer-core/package.json  — #8 cross-workspace skew
          reviewer-core had a breaking change but its version is unchanged.
          server/ consumes it via tsconfig path alias; forkers get no signal.
CRITICAL · server/package.json         — #2 MAJOR shipped as PATCH
          server inherits the reviewer-core MAJOR; current bump 0.4.0 → 0.4.1 is PATCH.
HIGH     · server/CHANGELOG.md         — #7 CHANGELOG missing on a MAJOR
HIGH     · reviewer-core/CHANGELOG.md  — #7 CHANGELOG missing on a MAJOR
```

### Suggested fix
```json
// reviewer-core/package.json
{ "name": "@devdigest/reviewer-core", "version": "1.0.0" }

// server/package.json
{ "name": "@devdigest/api", "version": "1.0.0" }
```
```md
// reviewer-core/CHANGELOG.md
## 1.0.0 — 2026-12-03
### Breaking
- Removed `groundingSummary` export. Use `reviewPullRequest`'s `outcome.grounding`
  (the summary string the server was already calling).
```
```md
// server/CHANGELOG.md
## 1.0.0 — 2026-12-03
### Breaking
- Internal consumer update for reviewer-core 1.0.0. No public API shape change,
  but any forker vendoring both packages must bump both.
```

### Override
Acceptable only when the author writes **"version bumps land at the release cut; tracking in #<issue>"** AND the referenced issue exists. Record verbatim.

---

## Fixture 2 — `feat:` PR with forgotten MINOR bump + missing CHANGELOG (`HIGH`)

### Diff summary
- `server/src/modules/skills/routes.ts` — new `GET /skills/:id/agents` route, additive
- `client/src/lib/hooks/skills.ts` — new `useSkillAgents` hook, additive
- `server/package.json` — unchanged (`"0.5.3"`)
- `client/package.json` — unchanged (`"0.5.1"`)
- PR title: `fix: add linked-agents preview to skills page`

### Classifier output
```
Classification
- server : MINOR  (new route, additive)
- client : MINOR  (new hook, additive)
```

### Findings
```
HIGH   · server/package.json  — #3 additive feature shipped as PATCH (actually NO bump)
         New route GET /skills/:id/agents. Bump 0.5.3 → 0.6.0.
HIGH   · client/package.json  — #3 additive feature, no bump
         New hook useSkillAgents. Bump 0.5.1 → 0.6.0.
HIGH   · server/CHANGELOG.md  — #7 CHANGELOG missing on a MINOR
HIGH   · client/CHANGELOG.md  — #7 CHANGELOG missing on a MINOR
MEDIUM · PR title              — #5 says "fix:", diff is a feature; use "feat:"
```

### Suggested fix
Rename PR to `feat: add linked-agents preview to skills page`. Bump both `version` fields to the new MINOR. Add to each CHANGELOG:
```md
## 0.6.0 — 2026-12-03
### Added
- (server) GET /skills/:id/agents — returns the agents linked to a skill.
- (client) useSkillAgents() hook feeding the skill-preview side panel.
```

### Why HIGH, not CRITICAL
No consumer migration is required — the shape is additive. The failure mode is "downstream forkers can't tell a feature shipped", which is annoying but not breaking. CRITICAL is reserved for actual breaks (#2, #6, #8).

---

## Fixture 3 — correctly classified PATCH (`READY`, calibration reference)

### Diff summary
- `server/src/adapters/llm/anthropic.ts` — fix: fall back to `tool_choice: 'auto'` when the model rejects `type: 'tool'`
- `server/src/adapters/llm/anthropic.test.ts` — new regression test for the fallback
- `server/package.json` — `"0.5.3"` → `"0.5.4"` (PATCH)
- `server/CHANGELOG.md` — added `## 0.5.4 — 2026-12-03 ### Fixed — Anthropic adapter falls back to auto tool_choice on reasoning-model variants`
- PR title: `fix(anthropic): tool_choice fallback for models that reject forced tool`

### Classifier output
```
Classification
- server : PATCH   (internal adapter fix, no shape change on any boundary file)
- others : NO-BUMP

Findings: none.

Verdict: READY — correctly classified PATCH with CHANGELOG entry and matching PR title.
```

### Suggested PR description additions
- *Behaviour:* adapter transparently retries once with `tool_choice: 'auto'` + a system-prompt nudge when the API rejects the forced tool.
- *Scope:* `server/` only; no change to `reviewer-core`, no client-side change.
- *Migration:* none.

---

## Calibration notes

- **Bias toward over-classifying.** When unsure between MINOR and MAJOR, pick MAJOR; between PATCH and MINOR, pick MINOR. The cost of under-signalling a break is far higher than over-signalling.
- **MAJOR on monorepo workspaces means something.** Even without npm publish, the version number is the only automatic signal to course students who fork and `git pull`.
- **One PR can be two bumps.** `reviewer-core` MAJOR + `server` MAJOR + `client` MINOR + `e2e` NO-BUMP in one PR is legitimate. The classifier runs per workspace; bump each independently.
- **CHANGELOG headings are the source of truth.** `### Added` → MINOR, `### Fixed` → PATCH, `### Breaking` → MAJOR, `### Deprecated` → MINOR (soft-signal), `### Removed` → MAJOR.
- **Pre-1.0 gets a half-grade pardon.** A pre-1.0 workspace's CRITICAL downgrades to HIGH — breaks are expected during the shakedown — but the finding still reports.
- **Conventional-commit headers are a helpful cross-check, not the source of truth.** If the title says `fix:` but the diff is a feature, the diff wins. The skill rewrites the title; it doesn't downgrade the classification.
