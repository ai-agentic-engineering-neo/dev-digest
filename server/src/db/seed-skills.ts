/**
 * Skills seeded for the Test Quality Reviewer, in prompt order. A fourth one
 * (`docs/skill-examples/flaky-tests`) is added through the import flow in the UI.
 */
export const SEED_SKILLS = [
  {
    name: 'branch-coverage-gaps',
    description:
      'Use when the diff adds or changes conditional logic. Flag every new branch that no test exercises.',
    type: 'rubric' as const,
    body: `For each new or changed \`if\`, \`switch\` case, ternary, early return, \`catch\` and \`??\`/\`||\` fallback:

1. Name the input that takes this branch.
2. Look for a test in the diff that sends it and asserts the outcome.
3. If there is none, report the branch: cite its line, give the input, and say what defect would go unnoticed.

Error branches count. A test that only reaches a branch without asserting its result does not cover it.`,
  },
  {
    name: 'corner-cases',
    description:
      'Use when reviewing tests for new behaviour. Flag missing empty, boundary and failure inputs.',
    type: 'rubric' as const,
    body: `Check the tests against the inputs that apply to the changed code:

- empty string / array / object, \`null\`, \`undefined\`;
- \`0\`, negative numbers, the exact limit and one past it;
- one item, many items, duplicates;
- non-ASCII text and very long input;
- a dependency that rejects or times out.

Report a missing case only when the code would plausibly behave differently for it. A happy-path-only test of code with limits or error handling is a finding.`,
  },
  {
    name: 'over-mocking',
    description:
      'Use when tests introduce mocks or spies. Flag tests that verify the mocks instead of the behaviour.',
    type: 'convention' as const,
    body: `Mock only at process boundaries: network, LLM, clock, randomness, third-party services.

Flag a test that:
- mocks the module or function it claims to test;
- mocks pure in-repo helpers that could run for real;
- asserts only \`toHaveBeenCalled…\` when a return value or state change is observable;
- hand-writes a mock response the real dependency could never produce.`,
  },
];
