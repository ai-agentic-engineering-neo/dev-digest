---
name: breaking-change
description: Flag the diff when it removes, renames or changes the signature of a public route, exported function or client method that existing consumers call, without keeping the old contract working.
type: security
---

## What to check
- A route removed, or its path or HTTP method changed (`POST /api/blog/comments` → `POST /api/comment/add`).
- Path params renamed or reordered (`/:id` → `/:blogId`), or a query param removed or renamed.
- A request body or query field that became required, or changed type.
- A status code changed for the same outcome (`200` → `201`, `404` → `200` with `null`).
- An exported function or API client method removed, renamed, or given new or reordered parameters.

## How to decide
- Ask: does a caller written against the old code still work, unchanged, against the new code? If not, the change is breaking.
- Look for the old name in the diff's remaining code. A caller the diff left behind is proof the change breaks something.
- An alias that keeps the old route or function and delegates to the new one makes the change compatible.

## Example
Bad: the old route is gone, and every deployed client calling it now gets a 404.
```js
- router.post('/api/blog/add-comment', addComment);
+ router.post('/api/comment/add', addComment);
```
Good: the new route is added and the old one stays as an alias.
```js
router.post('/api/comment/add', addComment);
router.post('/api/blog/add-comment', addComment); // deprecated alias, see deprecation-policy
```

## Severity
- **CRITICAL**: a public route or exported client method is removed or renamed with no alias, or a required parameter is added.
- **WARNING**: the change is breaking, but the only consumers visible in the diff are updated in the same PR. External clients may still break.
- **SUGGESTION**: the old name is kept, but nothing points callers to the new one.

## Do not flag
- Private helpers, unexported functions, UI components and pages.
- A route or method that this same PR adds.
- Response-body shape changes: those belong to `response-schema`. Missing deprecation markers belong to `deprecation-policy`. A missing version bump belongs to `semver-discipline`.
