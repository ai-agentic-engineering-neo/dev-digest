---
name: deprecation-policy
description: Flag the diff when it deletes or replaces a public route, response field or exported function silently, instead of first marking it deprecated with a named replacement and a removal date.
type: security
---

## What to check
When the diff removes or replaces a public route, field or function, is the old one:
- still present for at least one release, delegating to the new implementation?
- marked as deprecated?
  - a `@deprecated` JSDoc tag on functions and client methods, naming the replacement;
  - `Deprecation: true` and `Sunset: <date>` response headers (and a `Link` to the replacement) on routes;
  - a field kept in the response alongside its replacement, and documented as deprecated.
- observable? A log line or metric when the old path is called, so you can see when it is safe to remove.
- announced? A changelog or migration note naming the replacement and the removal version or date.

## How to decide
- Silent deletion, where the old contract is simply gone, is the failure this skill exists for.
- A deprecated alias with no replacement name or removal date counts only as a partial path.
- Removing something that was already marked deprecated in an earlier release, with its sunset date past, is the policy working correctly. Do not flag it.

## Example
Bad: the route is deleted, so clients find out from a 404.
```js
- router.post('/api/blog/comments', getComments);
```
Good: the old route is kept, marked, logged, and delegates to the new handler.
```js
/** @deprecated since 1.5.0, removed in 2.0.0. Use GET /api/comment/blog/:blogId */
router.post('/api/blog/comments', (req, res, next) => {
  res.set('Deprecation', 'true');
  res.set('Sunset', 'Sat, 01 May 2027 00:00:00 GMT');
  res.set('Link', '</api/comment/blog/' + req.body.blogId + '>; rel="successor-version"');
  log.warn({ route: 'POST /api/blog/comments' }, 'deprecated route called');
  req.params.blogId = req.body.blogId;
  return getCommentsByBlog(req, res, next);
});
```

## Severity
- **WARNING**: a public route, field or exported method is removed or replaced with no deprecation step.
- **SUGGESTION**: a deprecated alias exists but lacks a replacement name, a sunset date or a log line.
- Do not raise this to CRITICAL. The breakage itself is reported by `breaking-change` / `response-schema`; this skill reports the missing transition.

## Do not flag
- Code that was never public: internal helpers, UI components, pages.
- Removals of items already deprecated in a previous release whose sunset date has passed.
- Anything this same PR adds and then changes.
