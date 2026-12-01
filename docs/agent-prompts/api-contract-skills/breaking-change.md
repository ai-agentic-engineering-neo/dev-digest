---
name: breaking-change
description: Flag a change when it removes, renames or alters the behaviour of an existing public contract (HTTP route, request or response shape, exported library API) so that a consumer written against the old version fails or silently behaves differently.
type: rubric
---

#### Rule
A public contract is everything a consumer outside the changed module can depend
on: HTTP routes, request and response shapes, status and error codes, and the
exported API of a library (functions, classes, methods, types, options, entry
points). A change must not make a correctly written consumer fail or silently get
a different result.

#### Procedure
1. From the removed and added lines, list each public item the diff deletes,
   renames, moves or changes.
2. For each, write down one concrete old usage: a request, an import or a call.
3. Report it if that usage now errors, no longer compiles, or behaves differently,
   and nothing in the diff keeps the old usage working.

Changes to the types and requiredness of response fields belong to the
`response-schema` rule. Report one problem once.

#### Flag
- **Routes**: a path or method removed or renamed; a path parameter renamed in a
  way that changes what matches; changed route precedence or matching.
- **Requests**: an input renamed or removed; a new required input; a narrower set
  of accepted values; a different default.
- **Exports**: a symbol, method, option or package entry point removed or renamed;
  a parameter added without a default, reordered or narrowed.
- **Behaviour**: the same call now throws, rejects, returns early, runs in another
  order or changes what a default does.

#### Bad
```ts
// HTTP: the old path stops existing
-app.get('/teams/:teamId/members', listMembers);
+app.get('/groups/:groupId/members', listMembers);

// Library: existing two-argument calls now pass `options` as `locale`
-export function formatDate(date: Date, options?: Options): string
+export function formatDate(date: Date, locale: string, options?: Options): string
```

#### Good
```ts
app.get('/groups/:groupId/members', listMembers);
app.get('/teams/:teamId/members', listMembers); // old path still served

export function formatDate(date: Date, options?: Options & { locale?: string }): string
```

#### Do not flag
- New routes, exports or optional inputs whose default keeps the old behaviour.
- Looser input validation.
- Internal code that no route or package entry point exposes.
- A fix that restores documented behaviour, unless the diff shows consumers
  relying on the old one.
- Items introduced by this same diff.

#### Severity
- `CRITICAL`: a concrete old usage fails or changes behaviour and the diff keeps
  no compatible path. Updating callers in the same repository does not protect
  external or already deployed consumers.
- `WARNING`: only unusual usage is affected, or the diff does not show whether the
  item is public.

#### In the finding
Give old and new signature, the usage that breaks, and a compatible way to make
the same change.
