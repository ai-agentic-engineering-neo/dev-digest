---
name: semver-discipline
description: Flag the diff when it ships a breaking API change without a major version bump, a versioned route (/v2) or a BREAKING CHANGE note, or when it bumps the major version for a purely additive change.
type: security
---

## What to check
Use this table to decide which bump a change needs:

| Change | Required bump |
|---|---|
| A route, field, export or parameter is removed or renamed; a type is changed; a field becomes required | **major** (or a new `/v2` route that leaves `/v1` intact) |
| A new route, optional field, optional parameter or export | **minor** |
| A bug fix with the same contract | **patch** |

- Is there a version signal in the diff: `package.json` `version`, an API version constant, a `/v2` prefix, a `CHANGELOG` entry, or a `BREAKING CHANGE:` note?
- Does the signal match the biggest change in the diff?

## How to decide
- Find the most severe contract change in the diff (as `breaking-change` and `response-schema` describe it), then compare it with the version signal.
- If the repo shows no versioning at all (no version field changes, no changelog, no versioned routes), report one finding for the PR and suggest the simplest signal. Do not report one per change.

## Example
Bad: a route is removed, but the version goes up as a minor.
```diff
- "version": "1.4.0",
+ "version": "1.5.0",
```
Good: a major bump with a note that explains the break.
```diff
- "version": "1.4.0",
+ "version": "2.0.0",
```
```md
## 2.0.0
### BREAKING CHANGE
- `POST /api/blog/add-comment` removed; use `POST /api/comment/add` with `{ blogId, content }`.
```
Also good: the new contract ships under `/api/v2/...` and `/api/v1/...` is unchanged.

## Severity
- **WARNING**: a breaking change with no major bump, no `/v2` route and no BREAKING note.
- **SUGGESTION**: a major bump for a purely additive change, or a correct bump with no changelog entry.
- Never CRITICAL: the version signal itself breaks no consumer.

## Do not flag
- Private packages or apps whose version nobody consumes, when the diff shows no versioning practice and the PR has no contract change.
- The breaking change itself: `breaking-change` and `response-schema` report that. This skill reports only the missing or wrong version signal, once per PR.
