---
name: response-schema
description: Flag a change to the shape of data returned to consumers (HTTP response, event payload, exported return type) when a field changes type, nullability, requiredness, nesting or allowed values, or when what is returned no longer matches the declared schema.
type: rubric
---

#### Rule
What a consumer receives is a promise: which fields exist, their types, whether
they are always present, and which values they can take. This covers HTTP response
bodies, error bodies, headers, stream events, and return types and emitted objects
of exported library functions.

#### Procedure
1. Find every changed schema, response type, mapper, serializer and `return` that
   builds output.
2. For each field compare before and after: type, required or optional, nullable,
   nesting, set of values, unit and format.
3. Check every return path, including early returns and error paths, against the
   declared schema or type.

#### Flag
- A field changes type: scalar to object, one item to a list, number to string.
- A field that was always present becomes optional, `null` or `undefined`, in the
  declaration or on a new code path.
- A result gains or loses a wrapper, or a synchronous return becomes a `Promise`.
- A union or enum returned to consumers gains a member.
- Same name and type, different meaning: unit, time format, ordering.
- One path returns a different shape than the others, or than declared.
- An undeclared internal field now reaches consumers (a spread of a row or a
  third-party object).
- A type is weakened to `any`, `unknown` or a loose record.

#### Bad
```ts
// `total` was a number that was always present
-const Invoice = z.object({ id: z.string(), total: z.number() });
+const Invoice = z.object({ id: z.string(), total: z.string().optional() });

// exported helper: callers did `findUser(id).name`
-export function findUser(id: string): User
+export function findUser(id: string): User | undefined
```

#### Good
```ts
// existing fields keep type and presence; the new format gets a new field
const Invoice = z.object({
  id: z.string(),
  total: z.number(),
  totalFormatted: z.string().optional(),
});

export function findUser(id: string): User
export function findUserIfExists(id: string): User | undefined
```

#### Do not flag
- A new field added next to unchanged ones, unless consumers validate strictly.
- An optional or nullable output that becomes always present.
- Internal types that never reach a response or an exported signature.
- Reordered keys or renamed local variables with identical output.

#### Severity
- `CRITICAL`: existing consumer code reading the old shape now crashes, fails to
  compile or silently computes a wrong value.
- `WARNING`: a new union member, a weakened type, or a mismatch with the declared
  schema that no known consumer path is shown to hit.

#### In the finding
Name the field, show before and after, state what a consumer reading it now gets,
and propose an additive alternative.
