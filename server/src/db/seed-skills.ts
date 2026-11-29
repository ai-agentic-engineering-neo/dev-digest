import type { SkillSource, SkillType } from '@devdigest/shared';

/**
 * Demo skills (mirrors the Skills Lab design). Descriptions are directive: they
 * say when the agent applies the skill. `links` lists, per agent the skill is
 * linked to, the link's order and per-agent enabled flag (a skill may be linked
 * to more than one agent — e.g. `test-coverage-nudge` links to both the
 * Security Reviewer and the Test Quality Reviewer).
 */
export interface SeedSkill {
  name: string;
  description: string;
  type: SkillType;
  source: SkillSource;
  enabled: boolean;
  body: string;
  links: Array<{ agent: string; order: number; enabled: boolean }>;
}

export const SEED_SKILLS: SeedSkill[] = [
  {
    name: 'pr-quality-rubric',
    description: 'Rubric for evaluating overall PR quality across correctness, tests, and clarity.',
    type: 'rubric',
    source: 'manual',
    enabled: true,
    links: [{ agent: 'Security Reviewer', order: 0, enabled: true }],
    body: `# PR Quality Rubric

Evaluate the pull request against the following dimensions. For each, return a finding only when the issue is **worth the author's time** — aim for 5 high-signal findings, not 50.

## Correctness
- Does the change do what the PR description claims?
- Are edge cases (empty input, nulls, concurrency) handled?

## Security
- Any secrets, tokens, or credentials in the diff?
- Untrusted input reaching a sink (SQL, shell, fetch)?

## Tests
- New branches covered by assertions?
- Are tests meaningful (not just snapshot churn)?

## Scope
- Does the diff stay within the stated intent?
- Flag out-of-scope changes separately rather than blocking.`,
  },
  {
    name: 'no-then-chains',
    description: 'House rule: always use async/await instead of promise .then() chains.',
    type: 'convention',
    source: 'extracted',
    enabled: true,
    links: [{ agent: 'Security Reviewer', order: 1, enabled: false }],
    body: `# No .then() chains

Report new code that chains \`.then()\` / \`.catch()\` on a promise where \`async\`/\`await\` would read more clearly. Do not report existing untouched lines or callback APIs that have no promise form.`,
  },
  {
    name: 'secret-leakage-gate',
    description: 'Detects sk_live, service_role, and NEXT_PUBLIC-exposed secrets in the diff.',
    type: 'security',
    source: 'community',
    enabled: true,
    links: [{ agent: 'Security Reviewer', order: 2, enabled: true }],
    body: `# Secret leakage gate

Report as CRITICAL any added line that contains a live credential:

- Payment keys with a live prefix (for example \`sk_live_\`).
- Database or backend service-role keys.
- Secrets exposed to the browser through a public environment prefix (\`NEXT_PUBLIC_\`).

Quote only the first 4 characters of the value in the rationale.`,
  },
  {
    name: 'lethal-trifecta',
    description: 'Flags PRs combining private data access, untrusted input, and external communication.',
    type: 'security',
    source: 'community',
    enabled: true,
    links: [{ agent: 'Security Reviewer', order: 3, enabled: true }],
    body: `# Lethal trifecta

Flag a change when the same code path combines all three:

1. Access to private data (database rows, files, secrets).
2. Exposure to untrusted content (user input, web pages, issue text).
3. A way to communicate externally (HTTP request, email, webhook).

List which of the three components each file contributes.`,
  },
  {
    name: 'phantom-api-gate',
    description: 'Detects imports of functions/modules that do not exist in the repository.',
    type: 'security',
    source: 'imported_file',
    enabled: false,
    links: [{ agent: 'Security Reviewer', order: 4, enabled: false }],
    body: `# Phantom API gate

Flag an import or call to a function, method or module that cannot be found in the repository or its declared dependencies. Hallucinated APIs often look plausible; verify the symbol exists before accepting it.`,
  },
  {
    name: 'test-coverage-nudge',
    description: 'Suggests tests when new branches lack coverage.',
    type: 'custom',
    source: 'manual',
    enabled: true,
    links: [
      { agent: 'Security Reviewer', order: 5, enabled: false },
      { agent: 'Test Quality Reviewer', order: 2, enabled: true },
    ],
    body: `# Test coverage nudge

When the diff adds a conditional branch, an error path or a new exported function without a matching test change, suggest one concrete test case.`,
  },
  {
    name: 'test-branch-coverage',
    description: 'Checks that every branch the diff adds is exercised by a test, not just the happy path.',
    type: 'rubric',
    source: 'manual',
    enabled: true,
    links: [{ agent: 'Test Quality Reviewer', order: 0, enabled: true }],
    body: `# Test branch coverage

List every branch the diff adds (if/else arms, switch cases, early returns, catch blocks) and name the test that covers each one.

## Error paths
- Does a test exercise the catch block or error return, not just the success case?
- Is a thrown/rejected error asserted on (type, message, or code), not merely swallowed?

## Fallback operands
- For every \`??\` or \`||\` used as a default, is there a test where the left-hand side is nullish/falsy so the fallback actually runs?

## Happy-path-only tests
- A test suite that only drives the success path counts as an uncovered-branch finding. Name the specific missing case(s) (e.g. "no test drives the \`items.length === 0\` branch", "the \`??\` fallback on line 42 is never exercised").`,
  },
  {
    name: 'test-double-smells',
    description: 'Checklist for mocks/stubs/fakes that make a test pass without testing anything.',
    type: 'convention',
    source: 'manual',
    enabled: true,
    links: [{ agent: 'Test Quality Reviewer', order: 1, enabled: true }],
    body: `# Test double smells

Check new or changed tests against this checklist:

- **Mocking the unit under test.** The thing the test claims to verify is itself mocked or stubbed out.
- **Interaction-only assertions.** The test asserts that a mock was called (\`toHaveBeenCalled\`/\`toHaveBeenCalledWith\`) instead of asserting on the observable output or state the call should produce.
- **Fakes that never fail.** A fake/stub always returns the success case and has no path to simulate an error or edge case the real dependency can produce.
- **Drifted mock signatures.** A mock's shape (args, return type, fields) no longer matches the real dependency it stands in for.
- **No assertion at all.** The test runs code but never asserts anything, so it can't fail.
- **Disabled tests.** \`.skip\` or \`.only\` left in the diff.
- **Tautological expectations.** The expected value is computed with the same logic/formula as the implementation, so the test passes regardless of whether the implementation is correct.`,
  },
  {
    name: 'breaking-change',
    description: 'Use when a backend change might break callers of the public API surface — "will this break clients", "is this a breaking change", "can I rename/remove this route or field", "breaking change check", "перевір на breaking changes" — or before a PR touching routes, request validation, auth, error codes, SSE events, DB schema/migrations, or vendor/shared contracts. Finds changed request and response surfaces, classifies each as breaking / risky / compatible, traces affected consumers in client/ and e2e/, and proposes a safe migration path.',
    type: 'security',
    source: 'manual',
    enabled: true,
    links: [{ agent: 'API Contract Reviewer', order: 0, enabled: true }],
    body: `# Breaking Change Check

Find backend changes that break callers of the public API surface, and say how to ship them safely. Report only; do not edit code.

## Repo facts (read first)
- There is no \`/v1\` prefix and no declared API version, so the contract is implicit: routes, Zod contracts in \`server/src/vendor/shared/contracts/*.ts\` (imported as \`@devdigest/shared\`), SSE events, the error envelope \`body.error.{code,message,details}\`, and the persisted data shape.
- The client has a separate copy of the contracts in \`client/src/vendor/shared/\` that may already differ. Per \`AGENTS.md\`, edit the copy the package imports and check the other.
- Consumers live in \`client/src\` (hooks in \`client/src/lib/hooks/*\`, \`apiFetch<T>\`) and \`e2e/\` flows. Read \`server/INSIGHTS.md\` before starting.

## Workflow

1. **Scope the diff.** Compare against the base branch (\`git diff main...HEAD --stat\`, then the full diff for backend paths). Ignore tests, docs, logging and refactors with identical observable behaviour.

2. **List changed surfaces, requests and responses alike.**
   - Routes: removed, renamed or moved path; changed method; changed status codes.
   - Requests: new required body field, query param or header; removed or renamed field; narrower enum, tighter validation (\`.min\`, \`.max\`, \`.strict()\`); optional becoming required.
   - Auth: a permission or workspace-scoping requirement added or tightened.
   - Errors: changed \`code\`, status or envelope.
   - SSE: renamed or removed event, changed payload.
   - Data: a dropped, renamed or retyped column, a new NOT NULL or unique constraint existing rows may violate, a destructive migration.
   - Config: a renamed or newly required env var, a changed default.

3. **Classify each change.**
   - **Breaking:** an existing caller that worked before now fails or misreads data.
   - **Risky:** shape unchanged but behaviour or meaning shifted, or a caller-side \`switch\` or exhaustive match may not cope (new enum value, units, ordering, defaults).
   - **Compatible:** purely additive (new route, new optional field, loosened validation).

4. **Trace consumers.** For each Breaking or Risky item, grep \`client/src\` and \`e2e/\` for the path, the \`@devdigest/shared\` type name and the field names. Report the consumers with \`file:line\`. If no consumer depends on the old behaviour, say so; do not assert breakage you cannot trace.

5. **Propose a safe migration path.** For every Breaking item, say whether it can be made non-breaking:
   - make the change additive (keep the old field or route, add the new one);
   - deprecate the old surface following the \`deprecation-policy\` skill (mark it, date it, name the replacement) instead of removing it;
   - if it must break, say it needs a version decision per the \`semver-discipline\` skill;
   - otherwise update the client and both contract copies in the same change.

6. **Response shape details.** For field-by-field before/after tables of response shapes, apply the \`response-schema\` skill rather than repeating it here.

## Output
Follow the output format and severity scale defined by the agent's own instructions; this skill defines none of its own. For each finding give: the surface (\`METHOD /path\`, event or column), the old and new behaviour, the class (Breaking, Risky or Compatible) as evidence, the traced consumers, and the suggested safe path.

If nothing in the diff touches the public surface, say so and list the files you checked and ruled out. Do not pad.

## Rules
- Evidence over guesses: cite \`file:line\` for every claim and read the code rather than inferring from names.
- Because responses are not validated at runtime, "typecheck passes" is not evidence that behaviour is unchanged.
- Do not edit code, contracts, lock files or other vendored skills. Suggest changes only.
- A shared-contract or route-shape change needs a spec first per \`server/AGENTS.md\`; mention it if the branch has none.`,
  },
  {
    name: 'deprecation-policy',
    description: 'Use when retiring outdated docs, specs, code, or API fields — mark them obsolete in place with date, reason, and replacement instead of silently deleting. Not for typo fixes or explicitly requested permanent deletions.',
    type: 'security',
    source: 'manual',
    enabled: true,
    links: [{ agent: 'API Contract Reviewer', order: 1, enabled: true }],
    body: `# Mark Obsolete, Don't Silently Remove

## Overview

When content stops being valid, **mark it obsolete in place** instead of deleting or overwriting it. A reader must always be able to tell what was retired, when, why, and what replaces it. Silent removal destroys context, breaks links, and leaves readers following guidance that has quietly changed.

This applies to docs, specs, ADRs, README sections, code, config, tests, and API fields.

## When to use

- A change makes part of a document, spec, API, or config wrong or superseded.
- You are about to delete or rewrite a section "because it's outdated".
- The user says: deprecate, supersede, replace the old approach, clean up old docs.

## When NOT to use

- Typo or formatting fixes.
- Pure additions.
- The user explicitly asked for permanent deletion.
- The content was never valid and has no history value (broken duplicate, accidental paste).

## Rules

1. **Mark, don't erase.** Keep outdated content and label it. Deletion is a separate, explicit step.
2. **Every marker has four fields:**
   - Status: Obsolete / Deprecated / Superseded
   - Date: \`YYYY-MM-DD\`
   - Reason: one line
   - Replacement: link or pointer, or "none"
3. **Demote visibly.** Old content stays readable but must not look current: strikethrough or an admonition for prose, \`@deprecated\` for code, \`deprecated: true\` for schemas.
4. **Link both ways.** The obsolete part points to the replacement. The replacement says "Supersedes: …".
5. **Use the format's native convention.** Don't invent a tag if one exists (JSDoc \`@deprecated\`, OpenAPI \`deprecated: true\`, ADR status, changelog "Deprecated" entry).
6. **Mark the smallest unit that is wrong.** One sentence, not the whole file, if only one sentence is invalid.
7. **Check references first.** Search for usages and links to the old part. Update them or flag them.
8. **Delete only when:**
   - the user asks, or
   - the content is trivially wrong with no history value, or
   - a stated retirement window has passed and nothing references it.

   Say what was removed in the summary or commit message.

## Procedure

1. Locate the exact outdated unit (sentence, section, function, field).
2. Search for references (\`grep\` for the name, anchor, or path).
3. Pick the native marker for the file type.
4. Write the marker with all four fields.
5. Add or confirm the replacement and link it back.
6. Update or flag the references found in step 2.
7. Report: what was marked, what replaces it, what (if anything) was deleted and why.

## Marker templates

**Markdown prose**
\`\`\`md
> **Obsolete (YYYY-MM-DD):** ~~old text~~ <reason>. See [replacement](#anchor).
\`\`\`

**Code (TS/JS)**
\`\`\`ts
/** @deprecated since YYYY-MM-DD: <reason>. Use {@link newFn}. Remove after <version/date>. */
\`\`\`

**OpenAPI / JSON schema**
\`\`\`yaml
oldField:
  deprecated: true
  description: "DEPRECATED YYYY-MM-DD: <reason>. Use \`newField\`."
\`\`\`

**ADR**
\`\`\`md
Status: Superseded by ADR-014 (YYYY-MM-DD)
\`\`\`
New ADR: \`Supersedes: ADR-009\`

**Config / env example**
\`\`\`sh
# DEPRECATED YYYY-MM-DD: <reason>. Use NEW_VAR instead.
OLD_VAR=
\`\`\`

## Good examples

**1. Doc step retired, with context kept**
\`\`\`md
> **Obsolete (2026-11-29):** ~~Run \`./scripts/seed.sh\` before \`dev.sh\`.~~
> \`dev.sh\` now seeds automatically. See [Local setup](#local-setup).
\`\`\`
Why it works: all four fields are present, the old step is still readable, and the replacement is linked.

**2. Code deprecation**
\`\`\`ts
/** @deprecated since 2026-11-29: returns unverified rules. Use {@link extractConventions}. Remove after v2.0. */
export function extractRules(diff: string) { … }
\`\`\`
Why it works: editors and linters surface it, and the removal condition is stated.

**3. ADR supersession**
\`\`\`md
# ADR-009: Store conventions in JSON files
Status: Superseded by ADR-014 (2026-11-29)
\`\`\`
\`\`\`md
# ADR-014: Store conventions in Postgres
Supersedes: ADR-009
\`\`\`
Why it works: the history is preserved and the link runs both ways.

**4. Partial retirement**
Only the invalid sentence is struck through and annotated. The rest of the section is untouched.
Why it works: the marker is scoped to what is actually wrong.

**5. API field**
\`\`\`yaml
reviewerId:
  deprecated: true
  description: "DEPRECATED 2026-11-29: use \`agentId\`. Removed in v2."
\`\`\`
Why it works: the field stays during the migration window and clients are told where to go.

## Bad examples

**1. Silent rewrite**
Delete the old paragraph and write a new one with no trace.
Why it fails: readers of the old guidance can't tell it changed or why.

**2. Vague marker**
\`\`\`md
(outdated)
\`\`\`
Why it fails: no date, reason, or replacement.

**3. Contradictory content, both looking current**
\`\`\`md
Run \`seed.sh\` first.
... (later) ...
\`dev.sh\` seeds automatically.
\`\`\`
Why it fails: two conflicting instructions, no signal which one is valid.

**4. Marked but orphaned**
\`> Obsolete: this approach is old.\` with no link to the replacement.
Why it fails: the reader knows it's dead but not what to do instead.

**5. Commented-out code as "deprecation"**
\`\`\`ts
// function extractRules() { … }
\`\`\`
Why it fails: no reason, date, or replacement, and it becomes permanent dead weight.

**6. Hard removal of a public field**
Delete \`reviewerId\` from the response in one release.
Why it fails: it breaks consumers with no migration window.

**7. Custom tag when a standard exists**
\`\`\`ts
// [OLD!!] don't use
\`\`\`
Why it fails: tooling can't see it. Use \`@deprecated\`.

**8. Over-marking**
Mark an entire file obsolete when one section is.
Why it fails: valid content gets distrusted and the real change is buried.

## Common rationalizations

| Thought | Reality |
|---|---|
| "Git history has it" | Readers of the current file don't read history. |
| "It's a small doc, just delete it" | Small docs get linked too. Check references. |
| "Nobody reads that section" | Then the marker costs nothing. Someone will hit it eventually. |
| "I'll clean it up later" | Later never comes. Mark it now, delete on a stated schedule. |`,
  },
  {
    name: 'response-schema',
    description: 'Use when backend changes in server/ might alter an HTTP or SSE response shape — "will this break the API", "check response schema", "breaking change in the backend", "contract check", "перевір контракт відповіді" — or before a PR touching routes, helpers/DTO mappers, repositories, DB schema/migrations, or vendor/shared contracts. Diffs the branch against its base, finds every response shape that changed, classifies each change as breaking / compatible, and traces affected client consumers',
    type: 'security',
    source: 'manual',
    enabled: true,
    links: [{ agent: 'API Contract Reviewer', order: 2, enabled: true }],
    body: `# Response Contract Check

Find backend changes that alter what an endpoint returns, and say whether the client will break. Report only; do not edit code.

## Repo facts (read first)
- Response contracts are Zod schemas in \`server/src/vendor/shared/contracts/*.ts\`, imported as \`@devdigest/shared\`. The client has a separate copy in \`client/src/vendor/shared/contracts/*.ts\` that may already differ.
- No route declares \`schema.response\`. Responses are NOT validated or stripped at runtime. A handler can return any shape and the compiler accepts it as long as its return annotation matches. So the drift to catch is mostly **a mapper, repository or service that returns something other than the contract describes**, not a schema edit.
- Client reads responses with \`apiFetch<T>\` (\`client/src/lib/api.ts\`), which only casts \`res.json() as T\`. SSE events are cast in \`client/src/lib/hooks/reviews.ts\`. A wrong shape fails silently at runtime in the UI, not at parse time.
- Errors are normalized to \`body.error.{code,message,details}\`. Treat that envelope as a contract too.
- Read \`server/INSIGHTS.md\` before starting and treat it as high-confidence guidance.

## Workflow

1. **Scope the diff.** Compare against the base branch (\`git diff main...HEAD --stat\`, then the full diff for backend paths). Ignore files that cannot affect a response: tests, docs, logging, pure internal refactors with identical output.

2. **List changed response surfaces.** For each hit, record \`METHOD /path\` or the SSE stream, plus the contract/type it returns. Look at:
   - \`server/src/modules/*/routes.ts\`: path, method, status codes, handler return annotation, new or removed routes, reply codes or \`reply.send\` shapes.
   - \`modules/*/helpers.ts\`, \`findings.ts\`, \`status.ts\` and other DTO mappers (\`toXDto\`): added, removed, renamed, retyped or re-nullable fields.
   - \`modules/*/repository*.ts\` and \`service.ts\`: changed selected columns, joins, defaults, ordering, pagination, or what is returned on not-found.
   - \`server/src/db\` schema and migrations: a dropped, renamed or retyped column that a mapper passes straight through.
   - \`server/src/vendor/shared/contracts/**\`: any Zod change.
   - \`reviewer-core/src/**\`: changes to \`Finding\`, \`Review\` or trace shapes that the server returns as-is.
   - \`platform/errors.ts\` and the error handler: changed \`code\`, status or envelope.
   - SSE/event emitters: event names or payload shapes.

3. **Compute before and after.** For each surface, write the old and new shape as a short field table (name, type, optional or nullable, enum values). Take the old shape from \`git show main:<file>\`. Take the new shape from the contract plus what the mapper actually returns. If they disagree, the contract is stale or the code is wrong; flag that.

4. **Classify each change.**
   - **Breaking:** field removed or renamed; type changed (including \`string\` → \`string | null\`, number → string, scalar → object, object → array); optional → required in a response the client builds from; enum value removed or renamed; status code or error \`code\` changed; route or SSE event removed or renamed; array → paginated object; changed ordering or default filter the UI depends on; changed null vs \`[]\` vs 404 on empty.
   - **Risky:** enum value added (client \`switch\` with no default); a new nullable field; a contract tightened with \`.strict()\`; behavior change with an identical shape (units, timezone, casing, ID format).
   - **Compatible:** new optional field; new route; new enum value with a client default branch; a loosened contract.

5. **Trace consumers.** For each Breaking or Risky item, grep \`client/src\` and \`e2e/\` for the path (\`api.get('/…')\`, hooks in \`client/src/lib/hooks/*\`), the type name from \`@devdigest/shared\`, and the field names. Report which components, hooks or e2e flows read the changed field, with \`file:line\`.

6. **Check the contract copies.** Run \`diff -rq server/src/vendor/shared client/src/vendor/shared\`. If the diff touches a contract, say whether the client copy was updated to match. Per \`AGENTS.md\`, edit the copy the package imports and check the other.

7. **Check coverage.** Say whether \`server/test/contracts.test.ts\` or an integration test (\`*.it.test.ts\`) covers the changed route's real output. Fixture-only tests do not count. If nothing covers it, recommend a test that calls the route (\`app.inject\`) and \`Schema.parse\`s the body.

8. **Optionally verify.** If a quick, read-only check is possible, run \`cd server && pnpm typecheck && pnpm test\`. If the client copy changed, run the client typecheck as well. Report the real output. Do not claim a pass you did not run.

## Output

\`\`\`
## Response contract check — <branch> vs <base>

Verdict: BREAKING | RISKY | COMPATIBLE | NO RESPONSE CHANGES

| # | Endpoint / stream | Change | Class | Client impact (file:line) |
|---|-------------------|--------|-------|---------------------------|

### Details
For each Breaking/Risky row: old shape → new shape, why it is classified so, affected consumers, suggested fix (restore the field, add a compatibility alias, version the route, or update client + both contract copies in the same change).

### Gaps
- Contract copies out of sync: …
- No test covering real output of: …
- Contract and mapper disagree: …
\`\`\`

If there are no response-affecting changes, say \`NO RESPONSE CHANGES\` and list the files you checked and ruled out. Do not pad.

## Rules
- Evidence over guesses: cite \`file:line\` for every claim, and read the code rather than inferring from names.
- A change that is only in the contract but not in the mapper's real output (or the reverse) is still a finding.
- Because nothing validates at runtime, "typecheck passes" is NOT evidence that the shape is unchanged. Say so when it matters.
- Do not edit code, contracts, lock files or other vendored skills. Suggest changes only.
- Medium or higher changes (shared contract, route request/response shape) need a spec first per \`server/AGENTS.md\`; mention it if the branch has none.`,
  },
  {
    name: 'semver-discipline',
    description: 'Use when reviewing backend changes (server/, reviewer-core/, shared contracts, DB schema) to decide whether they require a MAJOR version bump — trigger on "is this breaking", "does this need a major bump", "semver check", "breaking change check", before releasing or opening a PR that touches routes, Zod contracts, migrations or env config.',
    type: 'security',
    source: 'manual',
    enabled: true,
    links: [{ agent: 'API Contract Reviewer', order: 3, enabled: true }],
    body: `# Backend major-version-bump check

Decide whether the changes on this branch break backward compatibility for anyone consuming the backend. Report a verdict with evidence. Read-only: never edit files, bump versions or create tags.

## 1. Establish the diff
- Base = merge-base of HEAD and \`main\` (\`git merge-base HEAD main\`). If the user names another base or a tag, use that.
- Collect \`git diff --name-status <base>...HEAD\` plus uncommitted changes (\`git status --porcelain\`).
- Keep only backend-relevant paths: \`server/src/**\`, \`server/package.json\`, \`reviewer-core/src/**\`, \`server/src/vendor/shared/**\`, \`server/src/db/**\`. If none changed, answer "No backend changes — no bump needed" and stop.
- Read \`server/INSIGHTS.md\` first.

## 2. What counts as the public surface here
There is no \`/v1\` prefix and the version is \`0.0.0\`, so the contract is implicit. Treat these as public:
1. **HTTP API** — every route in \`server/src/modules/*/routes.ts\`: method, path, params, query, body, response, status codes, auth requirements, error shape.
2. **Zod contracts** in \`server/src/vendor/shared/contracts/*\` — they define the route schemas. Also check the divergent copy in \`client/src/vendor/shared\`: a contract change must be compatible with what the client sends/expects.
3. **Persistent data** — Drizzle schema \`server/src/db/schema/*\` and generated migrations \`server/src/db/migrations/*\`.
4. **Configuration** — env vars, defaults, ports, \`.env.example\`.
5. **Cross-package source contracts** — exports of \`reviewer-core/src\` consumed by server through the \`@devdigest/reviewer-core\` alias, and the structured findings / review output format.
6. **Runtime requirements** — Node engine range, Postgres/pgvector version, required external tools.

Internal (not breaking on their own): service/repository internals, private helpers, adapters behind the DI container, prompts text, tests, docs, logging, perf. Exception: a prompt or adapter change that alters the *shape* of persisted or returned data is public.

## 3. Classify each change
For every changed item in the public surface, read the actual before/after (not just file names) and label it.

**BREAKING (major):**
- Route removed, renamed, moved, or method changed.
- Request: new required field/param/header; field removed, renamed or retyped; validation tightened (narrower enum, lower max, new \`.min\`, \`.strict()\`); optional → required.
- Response: field removed, renamed, retyped, made nullable; enum value removed or semantic meaning changed; status code or error body shape changed; pagination/ordering default changed.
- Auth/permission requirement added or tightened.
- DB: column/table dropped, renamed, retyped, NOT NULL added without default, unique/FK constraint added that existing data may violate, destructive or non-reversible migration, data backfill that changes meaning.
- Config: env var removed/renamed or newly required, default changed in a behaviour-affecting way.
- Runtime: Node/Postgres/pgvector minimum raised.
- \`reviewer-core\` export removed/changed signature, or findings output schema changed incompatibly.

**NON-BREAKING (minor/patch):**
- New route; new optional request field; new response field; new enum value *only if* consumers can safely ignore it (flag as "risky" if a client switch/exhaustive match exists); validation loosened; new nullable/defaulted column; additive migration; new optional env var with a safe default; bug fix restoring documented behaviour (patch).

**UNCLEAR:** anything you cannot classify from the diff. Do not guess — list it with the specific question that would resolve it.

## 4. Verify, don't assume
- For each BREAKING candidate, grep for consumers: \`client/src\`, \`e2e/\`, \`reviewer-core\`, and docs/README examples. State whether a consumer is affected or the change is unreachable.
- For each migration, open the SQL and check for \`DROP\`, \`RENAME\`, \`ALTER ... TYPE\`, \`SET NOT NULL\`, new constraints.
- For contract diffs, compare both vendor copies and say which one the package imports.
- Check whether a deprecation path exists (old field kept alongside new). If so, downgrade to non-breaking and say why.
- Check whether the change is behind a flag or only touches unreleased/never-shipped code (new, unmerged-to-main routes added earlier on this same branch are not breaking relative to \`main\`).

## 5. Verdict rules
- Any confirmed BREAKING item → **MAJOR bump required**.
- No breaking items, but new capabilities → **MINOR**.
- Only fixes/internal → **PATCH** (or none).
- Any UNCLEAR item that could be breaking → **MAJOR (provisional)** — never silently round down.
- Pre-1.0 note: \`server/package.json\` is \`0.0.0\`. State the verdict by semver rules, then add one line noting that under 0.x a breaking change conventionally bumps MINOR; let the user decide the policy. Do not choose for them.`,
  },
];
