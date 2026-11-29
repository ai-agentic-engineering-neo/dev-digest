---
name: deprecation-policy
description: Flag a public route, field, option or exported symbol when it is removed, renamed or replaced without first being kept working and marked deprecated with a named replacement, or when a deprecation gives consumers no migration path.
type: rubric
---

#### Rule
Public contract items are retired in two steps. First the old item keeps working,
is marked deprecated and points to its replacement. It is removed only in a later
major release. This applies to HTTP routes, request and response fields, and a
library's exported functions, classes, methods, types, options and entry points.

#### Procedure
1. List each public item the diff removes, renames or supersedes.
2. For a removal, check whether the removed lines show it was already marked
   deprecated and whether this diff is a major release.
3. For a replacement, check that the old item still works and is marked.

#### What a complete deprecation has
- A marker consumers can see: `@deprecated` JSDoc on the symbol; a `Deprecation`
  response header (and `Sunset` once a date is known) on a route; `deprecated:
  true` in a published API schema.
- The replacement, by name.
- The version or date of removal, when the project states one.
- Old behaviour unchanged: preferably the old item delegates to the new one.

#### Flag
- An item deleted or renamed with no prior deprecation.
- A new replacement added while the old item is deleted in the same diff.
- A deprecation with no replacement and no reason.
- A "deprecated" item that now throws, does nothing or behaves differently.
- A removed deprecation marker on an item that is still going away.

#### Bad
```ts
-export function parseConfig(path: string): Config { /* ... */ }
+export function loadConfig(path: string): Config { /* ... */ }
```

#### Good
```ts
export function loadConfig(path: string): Config { /* ... */ }

/** @deprecated Use `loadConfig`. Will be removed in the next major. */
export function parseConfig(path: string): Config {
  return loadConfig(path);
}
```

```ts
app.get('/old-search', (req, reply) => {
  reply.header('Deprecation', '@1767225600'); // date it became deprecated
  reply.header('Link', '</search>; rel="successor-version"');
  return search(req);
});
```

#### Do not flag
- Internal or unexported code.
- Removal of an item the diff shows was already deprecated, shipped in a declared
  major release.
- Removal of an item explicitly marked experimental or unstable.
- Items added and removed within this same diff.

#### Severity
- `CRITICAL`: consumers lose an item with no deprecation step, so existing usage
  fails on upgrade.
- `WARNING`: a deprecation that is incomplete (no replacement, no visible marker),
  or the diff does not show whether the item is public.
- `SUGGESTION`: a working, marked deprecation that could name a removal version.

#### In the finding
Name the item, then give the exact alias, wrapper or marker that would keep old
consumers working.
