/**
 * Built-in skills used by the seed. A skill is a markdown instruction that is
 * inserted into the review prompt under `## Skills / rules`, below a
 * `### <name> (<type>)` heading, so body headings start at `####`.
 *
 * The DB row is the source of truth at run time; editing a body here only affects
 * skills that do not exist yet. The agents that use them keep these rules out of
 * their system prompts (see `docs/agent-prompts/README.md`).
 */

import type { SkillType } from '../vendor/shared/index.js';

export interface SeedSkill {
  name: string;
  /** The skill's interface, written as a directive ("Flag X when Y"). */
  description: string;
  type: SkillType;
  body: string;
}

const UNCOVERED_BRANCH_GATE: SeedSkill = {
  name: 'uncovered-branch-gate',
  type: 'rubric',
  description:
    'Flag changed code when a branch the diff adds or modifies (condition, early return, fallback, throw or catch) has no test that takes it and asserts its outcome.',
  body: `#### Rule
Every behaviour branch that this diff adds or changes needs a test that takes that
branch and asserts its outcome. A test of the function's happy path does not cover
its other branches.

#### Procedure
1. In the changed production code, list each branch the diff adds or modifies:
   - \`if\` / \`else if\` / \`else\`, early \`return\`, \`switch\` case and \`default\`
   - ternaries and \`??\` / \`||\` fallbacks that change the result
   - \`catch\` blocks, rejected promises, \`throw\` statements
   - guard clauses (not found, forbidden, invalid state, disabled flag)
2. For each branch, find a test in the diff whose input reaches it AND whose
   assertion would fail if the branch returned something else.
3. Report every branch without such a test. One finding per untested branch;
   merge branches only when a single missing test case would cover them all.

#### What counts as covered
- The input demonstrably satisfies the branch condition.
- The assertion checks what is specific to the branch: the returned value, the
  error type or code, the status code, the written row, the call NOT made.

#### What does not count
- Executing the line without asserting its effect.
- Only \`expect(result).toBeDefined()\` or "does not throw".
- A test whose name mentions the case while its input never reaches the branch.

#### Flag
\`\`\`ts
// source (changed)
export function refundAmount(order: Order, now: Date): number {
  if (order.status !== 'paid') throw new RefundError('not_paid');
  if (daysSince(order.paidAt, now) > 30) return 0;
  return order.total;
}
// test
it('refunds a paid order', () => {
  expect(refundAmount(paidYesterday, now)).toBe(100);
});
\`\`\`
Two findings: the \`not_paid\` throw and the older-than-30-days branch are untested.

#### Do not flag
- A branch the diff does not touch.
- A branch covered through a public caller (for example an \`app.inject\` test that
  sends the invalid input and asserts the status and error code).
- A table-driven test (\`it.each\`) whose rows reach every branch.
- Pure logging, metrics or comment changes, and type-only code.
- Branches the compiler proves unreachable (\`const _: never = x\`).

#### Severity
- \`CRITICAL\`: the untested branch decides money, permissions, data deletion or
  writes, or the error path of such an operation.
- \`WARNING\`: any other untested behaviour branch.
- \`SUGGESTION\`: an untested defensive fallback with no observable consequence.

If the diff changes branches and contains no test changes at all, say that an
existing test outside the diff may cover them, and use at most \`WARNING\`.

#### In the finding
Cite the untested branch lines in the source file. Name the condition, then give
the missing case as input and expected outcome, for example: "order paid 31 days
ago → returns 0".`,
};

const CORNER_CASE_CHECKLIST: SeedSkill = {
  name: 'corner-case-checklist',
  type: 'rubric',
  description:
    'Flag changed logic when tests miss a relevant edge input such as a boundary value, empty or absent value, pagination limit or time boundary.',
  body: `#### Rule
When the diff adds or changes logic over inputs, the tests must exercise the edges
of those inputs, not only a typical value. Walk this checklist for each changed
function or route and report each relevant edge that no test exercises.

#### Checklist (apply only the rows that fit the input)

| Input | Edges to look for |
|---|---|
| Numeric threshold (\`>\`, \`>=\`, \`<\`, \`<=\`) | exactly the limit, one below, one above |
| Numbers | \`0\`, negative, non-integer, very large, \`NaN\` after parsing |
| Strings | empty, whitespace only, at and over the max length, unicode, different case |
| Collections | empty, one item, many, duplicates, unordered input |
| Optional values | \`undefined\`, \`null\`, and a falsy but valid value (\`0\`, \`''\`, \`false\`) |
| Pagination | first page, last page, page past the end, limit \`0\` and maximum |
| Time | the exact boundary instant, time zone / day change, month end, leap day |
| Money | rounding at half a unit, zero amount, currency without minor units |
| Lookups | missing id, id owned by another tenant or user |
| Repeated calls | same request twice, concurrent calls on one resource |

#### How to decide that an edge is relevant
Report an edge only when you can say how the code in this diff could treat it
differently: a comparison, an index, a division, a fallback, a loop, a parse.
No line of code that depends on the edge means no finding.

#### Flag
\`\`\`ts
// source: added
const pageSize = Math.min(query.limit || 20, 100);
// test: only limit = 10
\`\`\`
Report: \`limit = 0\` silently becomes 20 (falsy fallback), and the cap at 100 is
never exercised (use 100 and 101).

\`\`\`ts
// source: added
if (items.length > MAX_ITEMS) throw new TooManyItems();
// test: 3 items, and 500 items
\`\`\`
Report: exactly \`MAX_ITEMS\` and \`MAX_ITEMS + 1\` are untested, so changing \`>\` to
\`>=\` would pass the suite.

#### Do not flag
- Edges already rejected by a schema that is itself tested.
- Edges the types make impossible (a non-optional value cannot be \`undefined\`),
  unless the value comes from outside the process (request, file, env, database
  JSON, third-party response).
- A generic wish list ("also test unicode") with no code that could behave
  differently.
- Edges of code the diff does not change.

#### Severity
- \`CRITICAL\`: the untested edge sits on a money, permission or data-loss decision
  and the code as written plausibly gets it wrong.
- \`WARNING\`: an untested boundary or empty/absent-value case.
- \`SUGGESTION\`: an unlikely edge with a harmless failure.

#### In the finding
Group the edges of one function into one finding. List each as a concrete case:
input → expected result. Cite the source lines that treat the edge.`,
};

const OVER_MOCKING_SMELL: SeedSkill = {
  name: 'over-mocking-smell',
  type: 'convention',
  description:
    'Flag a test when it mocks the logic it claims to verify or asserts only on mocks, so it stays green if the behaviour breaks.',
  body: `#### Rule
Mock at the boundary of the system (network, LLM, GitHub, clock, randomness), not
inside the thing under test. Flag a test that stays green when the behaviour it
claims to verify is broken.

#### Question to ask for every new or changed test
"If I delete or break the production logic, does this test fail?" If the answer is
no, report it and name the change that would go unnoticed.

#### Flag
- The unit under test is itself mocked or spied with a replaced implementation.
- The assertion only returns the stubbed value:
\`\`\`ts
repo.findTotal.mockResolvedValue(100);
expect(await service.total(id)).toBe(100); // the service adds nothing that is checked
\`\`\`
- The only assertions are on calls (\`toHaveBeenCalledWith\`) while the observable
  result, state or error is never checked.
- \`vi.mock\` of a pure, in-process collaborator (mapper, validator, calculator,
  date formatter) that the test could simply run.
- The database or query builder is mocked to test a query: filters, joins,
  ordering and tenant scope are then not verified at all. Ask for an
  \`*.it.test.ts\` against real Postgres.
- A hand-written fake that re-implements the production rule, so both share the
  same bug.
- Stubs that return shapes the real dependency cannot return (partial objects
  forced with \`as any\` or \`as unknown as T\`) on a path the test relies on.
- Assertions on private helpers or exact internal call order, so a safe refactor
  breaks the test.
- Mocks that are never reset between tests, so one test's stub satisfies another.

#### Do not flag
- Fakes for real external boundaries: GitHub client, LLM provider, git, HTTP,
  clock (\`vi.useFakeTimers\`), random ids.
- A call assertion when the call IS the behaviour: an email sent, a job enqueued,
  an event published, or a call that must NOT happen.
- Dependency injection of the project's test doubles, followed by assertions on
  the outcome.
- A mock used only to force an error path that is hard to produce for real, when
  the test then asserts the handling.

#### Better alternatives to suggest
1. Call the real pure function with real input.
2. Use an in-memory fake behind the same interface and assert on its state.
3. For routes, use \`app.inject\` and assert status and body.
4. For queries, run against a throwaway database and assert on returned rows.

#### Severity
- \`CRITICAL\`: the only test of a money, permission or data-writing path cannot
  fail, because the logic it claims to check is mocked away.
- \`WARNING\`: a test that verifies mostly the mocks.
- \`SUGGESTION\`: unnecessary or brittle mocking where the behaviour is still checked.

#### In the finding
Cite the mocking and assertion lines. State one concrete mutation of the production
code that this test would not catch.`,
};

const BREAKING_CHANGE_DETECTOR: SeedSkill = {
  name: 'breaking-change-detector',
  type: 'rubric',
  description:
    'Flag a route or contract change when a client written against the old version can now fail or receive wrong data and the diff keeps no compatible path.',
  body: `#### Rule
A change is breaking when a client written against the old contract can now fail or
receive wrong data. Compare the removed lines with the added lines of every route,
schema, shared contract type, response mapper and error mapping in the diff.

#### Breaking in a request
- A route, method or path segment is removed or renamed.
- A path, query, header or body field is renamed or removed while the server now
  requires the replacement or ignores the old value.
- A new required field, or an optional field becomes required, with no default.
- A narrower accepted input: type change, smaller \`max\`, larger \`min\`, new regex,
  removed enum value, \`.strict()\` added, stricter coercion.
- A changed default that alters what happens when the client omits the field.

#### Breaking in a response
- A field is removed or renamed, or moved into or out of a wrapper object.
- A type changes: \`number\` to \`string\`, object to array, bare array to
  \`{ items, next }\`.
- A value that was always present becomes \`null\` or optional.
- A new value in an enum that clients switch over exhaustively.
- A change of unit, format, rounding, ordering or pagination semantics under an
  unchanged name (cents to dollars, ISO string to epoch).
- A changed status code or error \`code\` for the same situation.
- An SSE event renamed, removed or with a different payload.

#### Acceptable only with a migration path
A breaking change is acceptable when the diff itself shows one of: a new versioned
route with the old one kept; old and new field served or accepted together; a
default that preserves the old behaviour. A note in the PR description, or updating
a client in the same repository, does not protect already deployed or external
clients: still report it and say which clients the diff updates.

#### Flag
\`\`\`ts
-  querystring: z.object({ repoId: z.string().uuid() })
+  querystring: z.object({ repository_id: z.string().uuid() })
\`\`\`
Existing callers sending \`repoId\` now fail validation.

\`\`\`ts
-  return { id: run.id, cost_usd: run.costUsd };
+  return { id: run.id, cost: run.costUsd };
\`\`\`
Clients reading \`cost_usd\` get \`undefined\` without any error.

#### Do not flag
- A new endpoint, or a new optional request field with a backward-compatible default.
- A new response field (unless the contract is strict on the client side).
- A looser input constraint.
- Internal renames where the serialized names and values are unchanged.
- Changes to a route introduced by this same diff.

#### Severity
- \`CRITICAL\`: any change above with no migration path on a contract that exists
  before this diff.
- \`WARNING\`: breaking only for unusual inputs, or consumers cannot be determined
  from the diff.
- \`SUGGESTION\`: compatible, but worth a deprecation note.

#### In the finding
Show old → new, name the request or code that breaks, and propose the compatible
way to make the same change. Use category \`bug\`.`,
};

const ROUTE_SIGNATURE_RUBRIC: SeedSkill = {
  name: 'route-signature-rubric',
  type: 'convention',
  description:
    'Flag an added or changed route when its input is not schema-validated, or its response shape, method, status codes, errors or pagination are inconsistent.',
  body: `#### Rule
Every route this diff adds or changes must declare a complete, consistent
signature. Score each touched route against the points below and report the ones
the changed lines violate.

#### 1. Declared and validated input
- Every part the handler reads (\`params\`, \`querystring\`, \`body\`, headers) has a zod
  schema in \`schema: { ... }\`.
- No \`req.body as SomeType\`, and no manual \`.parse(req.body)\` inside the handler.
- Strings and arrays have upper bounds; numbers from the query string are coerced
  and bounded; identifiers are validated as the format they have (\`uuid()\`).

#### 2. Predictable response
- The handler returns an explicit contract shape, not a database row or a third
  party object (new columns would leak into the API).
- One route returns one shape: not an object on one path and \`null\`, \`''\` or an
  array on another.
- A missing single resource is an error (404), an empty collection is \`[]\`.

#### 3. Method, path and status
- \`GET\` never writes. \`POST\` creates or triggers, \`PUT\` / \`PATCH\` update,
  \`DELETE\` removes.
- Creation answers \`201\`; accepted asynchronous work answers \`202\` with an id to
  follow; validation errors are \`400\` or \`422\`; conflicts are \`409\`.
- Paths are plural resource nouns, with ids in params, consistent with sibling
  routes in the diff. No verbs where a method already says it.

#### 4. Errors
- Errors go through the application error type and its envelope
  \`{ error: { code, message } }\`; no ad hoc \`reply.code(500).send('failed')\`.
- Error codes are stable identifiers; messages expose no internals.
- Failure is never reported as \`200\` with \`{ ok: false }\`.

#### 5. Naming and collections
- Field naming matches the surrounding contract (do not mix \`snake_case\` and
  \`camelCase\` in one API).
- List endpoints that can grow accept a bounded \`limit\` and a cursor or offset.

#### Flag
\`\`\`ts
app.get('/reports', async (req) => {
  const { days } = req.query as { days: string };
  return db.select().from(reports).where(since(Number(days)));
});
\`\`\`
No query schema (\`Number('abc')\` is \`NaN\`), raw rows returned, unbounded list.

#### Do not flag
\`\`\`ts
app.post('/reports', { schema: { body: CreateReport } }, async (req, reply) => {
  const report = await service.create(req.body);
  reply.code(201);
  return toDto(report);
});
\`\`\`
- Routes the diff does not touch, and existing conventions this diff merely follows.
- Health checks and other routes with no input needing no input schema.
- A response without a declared schema when an explicit mapper fixes its shape.

#### Severity
- \`CRITICAL\`: unvalidated input reaching a write or a query, or a raw row exposing
  internal fields.
- \`WARNING\`: wrong status code or method semantics, inconsistent shape or error
  envelope, unbounded list.
- \`SUGGESTION\`: naming or path consistency.

#### In the finding
Cite the route declaration or handler lines, name the violated point, and give the
corrected signature. A change that breaks existing clients is reported once, as a
breaking change, not again here.`,
};

/** Skills of each seeded agent, in prompt order. */
export const SEED_AGENT_SKILLS: Record<string, SeedSkill[]> = {
  'Test Quality Reviewer': [UNCOVERED_BRANCH_GATE, CORNER_CASE_CHECKLIST, OVER_MOCKING_SMELL],
  'API Contract Reviewer': [BREAKING_CHANGE_DETECTOR, ROUTE_SIGNATURE_RUBRIC],
};
