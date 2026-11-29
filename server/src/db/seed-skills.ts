/**
 * Built-in skills seeded for the Test Quality Reviewer (M2). A skill is
 * text-only review guidance: name + directive description + markdown body.
 * The DB row is the source of truth at run time; editing a body here only
 * affects freshly seeded workspaces. A fourth skill (flaky-test-patterns)
 * ships as an import fixture in docs/skill-examples/ instead of being seeded,
 * so the import path is exercised end to end.
 */

export interface SeedSkill {
  name: string;
  description: string;
  type: 'rubric' | 'convention' | 'security' | 'custom';
  body: string;
}

export const TEST_BRANCH_COVERAGE: SeedSkill = {
  name: 'test-branch-coverage',
  description:
    'Use on every PR that changes production logic. Map each new branch, early return and error path to a test that exercises it; flag every branch no test reaches.',
  type: 'rubric',
  body: `# Branch coverage of changed code

For each changed function, enumerate its decision points before reading the tests:

- every \`if\` / \`else\` / \`else if\`, ternary, \`switch\` case and \`default\`
- early \`return\` / \`continue\` / \`break\` guards
- \`throw\`, \`catch\` blocks, rejected promises, \`?? fallback\` and \`|| default\`
- optional chaining that short-circuits (\`a?.b\`) when the absent case changes behaviour

Then, for each decision point, find the test that drives execution down **each**
side and asserts on the observable result.

## Flag (WARNING unless noted)
- A new branch with no test that reaches it. Name the branch (file:line) and the
  input that would take it.
- Only the happy path is tested: the error / empty / not-found side of a new
  guard is never exercised.
- A \`catch\` block or error mapping with no test that makes the dependency fail.
  **CRITICAL** when the untested path handles auth, money, or data deletion.
- A test that reaches the branch but asserts nothing about its outcome (no
  \`expect\` on the return value, thrown error, or side effect).

## Do not flag
- Trivial getters, type-only code, logging lines.
- Branches already covered by an existing test outside the diff, when the diff
  shows that test file.`,
};

export const TEST_EDGE_CASES: SeedSkill = {
  name: 'test-edge-cases',
  description:
    'Use when a PR adds or changes logic over inputs (numbers, strings, collections, dates, limits). Check that the tests include the boundary and corner cases the code is sensitive to.',
  type: 'rubric',
  body: `# Corner cases and boundaries

Look at what the changed code is sensitive to, then check the tests probe it.

| Input kind | Cases a test should include |
|---|---|
| Numbers / limits | 0, 1, the limit, limit ± 1, negative, \`NaN\`, very large |
| Strings | empty, whitespace only, unicode / emoji, very long, mixed case when compared |
| Collections | empty, one item, duplicates, unsorted, the max size |
| Optional values | \`undefined\`, \`null\`, missing key vs present-but-empty |
| Dates / time | timezone offset, DST change, month end, leap day, \`now\` exactly at a cutoff |
| Pagination / ranges | first page, last partial page, page past the end, off-by-one at the boundary |
| Concurrency | the same operation twice (idempotency), two callers at once |

## Flag (WARNING)
- A comparison with a threshold (\`>\`, \`>=\`, \`<\`, \`<=\`) and no test exactly at the
  threshold: name the value that distinguishes \`>\` from \`>=\`.
- Parsing / validation with only well-formed inputs tested.
- New limits, caps or truncation with no test at and just over the limit.

## Do not flag
- Cases that the type system already rules out, unless the input comes from an
  external boundary (HTTP body, env, file, LLM output).`,
};

export const TEST_MOCKING_DISCIPLINE: SeedSkill = {
  name: 'test-mocking-discipline',
  description:
    'Use on every PR that adds or edits tests with mocks, stubs or spies. Flag mocks that replace the unit under test, assertions on mock calls instead of behaviour, and fakes that drift from the real contract.',
  type: 'convention',
  body: `# Mocking discipline

Mock at the boundary (network, LLM, GitHub, clock, randomness), not inside the unit.

## Flag
- **CRITICAL** — the test mocks the function it claims to test, or asserts only on
  the value it told the mock to return. The test cannot fail.
- **WARNING** — every collaborator is mocked, so the test only re-states the
  implementation (\`expect(repo.save).toHaveBeenCalledWith(...)\`) and never checks a
  result or state. Prefer an in-memory fake + an assertion on the outcome.
- **WARNING** — a hand-written fake returns a shape the real port can't return
  (missing fields, wrong nullability), so the code is tested against a contract
  that doesn't exist. Point at the port/type the fake should satisfy.
- **WARNING** — a mock set up in one test leaks into the next (module-level
  \`vi.mock\` state, \`mockReturnValue\` without reset, spies never restored).
- **SUGGESTION** — a module mock where dependency injection is already available
  (the class takes the collaborator in its constructor).

## In this codebase
- Hermetic tests use \`src/adapters/mocks.ts\` and in-memory stores implementing the
  module's \`ports.ts\`; a real repository must not be paired with \`MockUnitOfWork\`.
- No real LLM or GitHub call in any suite.`,
};

/** Seeded skills linked to the Test Quality Reviewer, in prompt order. */
export const TEST_QUALITY_SKILLS: SeedSkill[] = [
  TEST_BRANCH_COVERAGE,
  TEST_EDGE_CASES,
  TEST_MOCKING_DISCIPLINE,
];
