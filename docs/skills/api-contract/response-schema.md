---
name: response-schema
description: Flag the diff when a response or request body changes shape (a field renamed, removed, retyped, made nullable or optional, or nested differently) or when the client and server in the diff disagree on a field name.
type: security
---

## What to check
- A response field renamed or removed (`{ comments }` → `{ data }`, `author` → `user`).
- A changed type: `string` → `number`, `id` → `_id`, a date string → a timestamp, an array → an object.
- Nullability or presence: a field that used to always be present is now optional, `null`, or omitted on some paths.
- Nesting: the payload is wrapped (`res.json(items)` → `res.json({ items, total })`) or flattened.
- Client and server disagree: the client sends or reads a key the server does not use (`comment` vs `content`).

## How to decide
- Compare the object literal passed to `res.json` / `reply.send` / `return` before and after the change, then compare it with what the client reads (`res.data.x`, destructuring, TypeScript types).
- Adding an optional field is safe. Removing, renaming, retyping or wrapping a field is breaking.
- When the diff has both sides, check every key name on both. A one-word mismatch is the most common real bug.

## Example
Bad: the response is wrapped, so `res.data.map` crashes in every existing client.
```js
- res.json(comments);
+ res.json({ data: comments, total });
```
Bad: the client and the server name the same field differently.
```js
// client
api.post('/api/comment/add', { blogId, comment: text });
// server
const { blogId, content } = req.body; // content is undefined
```
Good: the new field is added next to the old one, and both sides use the same key.
```js
res.json({ comments, data: comments, total }); // comments kept until the next major
api.post('/api/comment/add', { blogId, content: text });
```

## Severity
- **CRITICAL**: a field that consumers read is renamed, removed or retyped, or the client and server in the diff disagree on a key.
- **WARNING**: a field becomes nullable or optional, or the shape changes, and no consumer of it is visible in the diff.
- **SUGGESTION**: an additive field has no documentation or type update.

## Do not flag
- New optional fields.
- Internal objects that are never serialized to a response.
- A removed route as a whole: that is `breaking-change`. Report each shape change once, not once per file that reads it.
