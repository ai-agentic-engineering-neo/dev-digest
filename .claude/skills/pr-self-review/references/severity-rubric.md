# Severity rubric (pr-self-review)

One scale for every skill. A skill's own labels (`CRITICAL`, `HIGH`, rule-category priorities
such as zod's "CRITICAL" categories) are **hints, not the verdict**: grade each finding here.

A **critical** finding blocks the PR. Use it only when you can point at the exact changed code
and explain the concrete failure. When in doubt between critical and major, choose **major**.

## critical: blocks the PR

The change, as written, will do one of these:

- **Break behavior**: a bug on a real code path, such as wrong result, crash, unhandled
  rejection, lost or corrupted data, a race that loses writes, or an infinite render or effect loop.
- **Open a security hole**: an injection (SQL, shell, path), a missing auth or tenancy
  (`workspaceId`) check on data access, a secret in code, user HTML rendered unsanitized,
  or SSRF to an internal URL.
- **Break a hard project rule**:
  - editing an existing migration;
  - an import that points outward across onion rings (the domain or application ring
    importing Drizzle, Fastify or an adapter);
  - a route querying the DB directly;
  - the shared-contracts copies drifting apart.
- **Break a contract**: a changed export, API shape or `@devdigest/shared` type whose callers
  are not updated.
- **Fail CI**: typecheck, lint, `lint:arch` or tests (the deterministic checks report these).

## major: does not block, must be listed

The change works but goes against the skill's rules with real cost:

- wrong layer or placement (logic in the wrong ring or folder, a fat component, business
  rules in a route or component);
- a React anti-pattern that will cause bugs later (stored derived state, effects used for
  data flow, missing cleanup);
- validation in the wrong place, a missing index on a new query, N+1 queries;
- a missing test for new non-trivial logic;
- a hardening gap with no current exploit.

## minor: suggestion

Naming, small readability issues, optional refactors, style the linter does not catch.

## Not a finding

- Problems in lines the change did not touch, unless the change makes them worse or depends on them.
- Duplicates of what typecheck, lint or `lint:arch` already report.
- Preferences the skill does not state, and speculative "might be a problem if…" with no code path.

## Confidence

- `high`: you read the code and the failure is certain.
- `medium`: likely, but it depends on context you could not fully check.
- `low`: a hunch. A low-confidence critical is downgraded to major automatically.
