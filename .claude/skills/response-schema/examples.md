# Response Schema — worked examples

Three fixtures showing the common leak shapes in DevDigest routes and the smallest fix for each.

---

## Fixture 1 — new route, no schema.response, raw-row leak (`CRITICAL`)

### Diff
```diff
+// server/src/modules/skills/routes.ts
+app.get("/skills", { schema: { querystring: ListQuery } }, async (req) => {
+  const { workspaceId } = await getContext(app.container, req);
+  const rows = await app.container.skillsRepo.list(workspaceId);
+  return rows;   // ← no mapper, no response schema
+});
```

### Finding
```
CRITICAL · server/src/modules/skills/routes.ts:65
Route:    GET /skills
Signal:   #2 raw-row leak (+ #1 missing response schema)
Leak:     workspaceId, createdAt (on every item)
Reason:   skills is workspace-scoped; client/src/lib/hooks/skills.ts parses Skill[]
          expecting the public DTO; the fastify-type-provider-zod serializer is
          disabled on this route because no schema.response is declared.
Fix:      declare response schema + map through toSkillDto
```

### Suggested fix
```ts
app.get("/skills", {
  schema: {
    querystring: ListQuery,
    response: { 200: z.array(Skill) },   // ← the serializer now strips extras AND type-checks
  },
}, async (req) => {
  const { workspaceId } = await getContext(app.container, req);
  return app.container.skillsRepo.list(workspaceId).then((rows) => rows.map(toSkillDto));
  // or — cleaner — push the mapping into the service:
  // return service.list(workspaceId);   // service returns Skill[] via toSkillDto
});
```

### Why CRITICAL
Two reinforcing problems: (a) no response schema, so the serializer is bypassed; (b) no mapper, so the raw Drizzle row ships. Grep in `client/src/lib/hooks/skills.ts:10` confirms the client consumes the path. Fix both at once — either alone is incomplete.

---

## Fixture 2 — hand-rolled error envelope on a 422 branch (`HIGH`)

### Diff
```diff
 app.post("/skills/import/preview", { schema: { body: ImportPreviewBody } }, async (req, reply) => {
   const { filename, content } = req.body;
   if (filename.endsWith(".zip")) {
+    return reply.status(422).send({
+      error: "Archive import not supported yet",
+      code: "archive_unsupported",
+    });
   }
   return service.importPreview(req.body);
 });
```

### Finding
```
HIGH · server/src/modules/skills/routes.ts:120
Route:    POST /skills/import/preview
Signal:   #6 hand-rolled error envelope (also #8 missing 422 schema)
Reason:   client/src/lib/api.ts parses errors as { error: { code, message, details } }
          — the ad-hoc { error, code } shape here sets error.message to undefined;
          the user sees an empty toast and the dev wonders why.
Fix:      throw an AppError; let platform/errors.ts serialise it uniformly.
```

### Suggested fix
```ts
// in the route
if (filename.endsWith(".zip")) {
  throw new AppError("archive_unsupported", "Archive import is not available yet — upload the SKILL.md directly.", 415);
}

// in the schema (next to the body declaration)
schema: {
  body: ImportPreviewBody,
  response: {
    200: SkillImportPreview,
    415: ApiErrorBody,     // ← the shared envelope
    422: ApiErrorBody,
  },
},
```

Also: promote the envelope to a shared Zod export so routes can import it in one line.

```ts
// server/src/vendor/shared/contracts/errors.ts  (new file, one-time extraction)
export const ApiErrorBody = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
```

### Why HIGH, not CRITICAL
The hand-rolled shape doesn't leak a secret — it just breaks the client's parse. User sees an empty toast; no data goes to the wrong place. Blocking would be over-strict; flag HIGH so the fix lands this cycle, not next.

---

## Fixture 3 — `z.unknown()` on a public settings response (`HIGH`)

### Diff
```diff
+app.get("/settings/providers", {
+  schema: { response: { 200: z.record(z.string(), z.unknown()) } },
+}, async () => {
+  return app.container.settings.listProviders();
+});
```

### Finding
```
HIGH · server/src/modules/settings/routes.ts:42
Route:    GET /settings/providers
Signal:   #4 overly-loose response shape (z.unknown() on a public endpoint)
Reason:   the serializer passes every field through unchanged; if listProviders()
          ever starts returning `apiKey: "..."` or `token: "..."` (a plausible
          future refactor), it ships straight to the client. The schema promises
          nothing, so TS never catches the drift.
Fix:      narrow to the concrete provider shape.
```

### Suggested fix
```ts
// server/src/vendor/shared/contracts/settings.ts
export const ProviderInfo = z.object({
  id: z.enum(["openai", "anthropic", "openrouter"]),
  configured: z.boolean(),
  models_loaded: z.number().int(),
  // no key, no token, no secret — those live in SecretsProvider, never cross the wire.
});
export type ProviderInfo = z.infer<typeof ProviderInfo>;

// route
app.get("/settings/providers", {
  schema: { response: { 200: z.array(ProviderInfo) } },
}, async () => {
  const raw = await app.container.settings.listProviders();
  return raw.map(toProviderInfo);     // always a mapper, never the raw object
});
```

### Why HIGH, not CRITICAL
Nothing leaks today — the current `listProviders()` returns safe fields. But the schema promises nothing, so the next person who adds a field to the service CAN leak with zero lint, zero TS error, zero review signal. Fix today; the extraction is five minutes.

### Override
Acceptable override only when the author says **"follow-up PR #<link> extracts ProviderInfo; the current list is a stub"** AND the current return value is manually audited for sensitive fields in the PR description.

---

## Calibration notes

- **Map, don't trust.** A `to*Dto` helper exists for every shared contract type; use it. Declaring a response schema narrows the WIRE shape — but if the handler's return type is wider, the serializer silently drops the extras. The declared schema becomes a false promise unless the handler's TS return matches.
- **Public vs internal is a judgement call.** By default, treat every route as public (reachable by some consumer). Only downgrade to INFO on Signal 4 after the author says internal-only in the override.
- **The envelope is sacrosanct.** Any error on any route goes through `throw AppError`. `reply.send({...})` with a different shape is a HIGH; `reply.send(err)` of a caught error is always CRITICAL — the stack trace is an information leak.
- **`fastify-type-provider-zod` serializes when the schema is declared** — once wired, extras are stripped automatically. Missing the declaration disables the serializer AND the runtime guard. Both must be on.
- **Status codes have schemas too.** If the route can emit 404 / 422 / 415, each needs an entry in `schema.response` pointing at `ApiErrorBody`. This is how the client parses the error consistently.
- **Secrets never cross the wire.** Anything that touches `SecretsProvider`, `settings/api-keys`, or an `anthropic` / `openai` / `github` token must be checked at the schema level — not just at the handler.
