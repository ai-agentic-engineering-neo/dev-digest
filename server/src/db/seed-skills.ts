import type { SkillSource, SkillType } from '@devdigest/shared';

/**
 * Demo skills (mirrors the Skills Lab design). Descriptions are directive: they
 * say when the agent applies the skill. `links` lists, per agent the skill is
 * linked to, the link's order and per-agent enabled flag (a skill may be linked
 * to more than one agent — e.g. `test-coverage-nudge` links to both the
 * Security Reviewer and the Test Quality Reviewer).
 */
export interface SeedSkill {
  name: string;
  description: string;
  type: SkillType;
  source: SkillSource;
  enabled: boolean;
  body: string;
  links: Array<{ agent: string; order: number; enabled: boolean }>;
}

export const SEED_SKILLS: SeedSkill[] = [
  {
    name: 'pr-quality-rubric',
    description: 'Rubric for evaluating overall PR quality across correctness, tests, and clarity.',
    type: 'rubric',
    source: 'manual',
    enabled: true,
    links: [{ agent: 'Security Reviewer', order: 0, enabled: true }],
    body: `# PR Quality Rubric

Evaluate the pull request against the following dimensions. For each, return a finding only when the issue is **worth the author's time** — aim for 5 high-signal findings, not 50.

## Correctness
- Does the change do what the PR description claims?
- Are edge cases (empty input, nulls, concurrency) handled?

## Security
- Any secrets, tokens, or credentials in the diff?
- Untrusted input reaching a sink (SQL, shell, fetch)?

## Tests
- New branches covered by assertions?
- Are tests meaningful (not just snapshot churn)?

## Scope
- Does the diff stay within the stated intent?
- Flag out-of-scope changes separately rather than blocking.`,
  },
  {
    name: 'no-then-chains',
    description: 'House rule: always use async/await instead of promise .then() chains.',
    type: 'convention',
    source: 'extracted',
    enabled: true,
    links: [{ agent: 'Security Reviewer', order: 1, enabled: false }],
    body: `# No .then() chains

Report new code that chains \`.then()\` / \`.catch()\` on a promise where \`async\`/\`await\` would read more clearly. Do not report existing untouched lines or callback APIs that have no promise form.`,
  },
  {
    name: 'secret-leakage-gate',
    description: 'Detects sk_live, service_role, and NEXT_PUBLIC-exposed secrets in the diff.',
    type: 'security',
    source: 'community',
    enabled: true,
    links: [{ agent: 'Security Reviewer', order: 2, enabled: true }],
    body: `# Secret leakage gate

Report as CRITICAL any added line that contains a live credential:

- Payment keys with a live prefix (for example \`sk_live_\`).
- Database or backend service-role keys.
- Secrets exposed to the browser through a public environment prefix (\`NEXT_PUBLIC_\`).

Quote only the first 4 characters of the value in the rationale.`,
  },
  {
    name: 'lethal-trifecta',
    description: 'Flags PRs combining private data access, untrusted input, and external communication.',
    type: 'security',
    source: 'community',
    enabled: true,
    links: [{ agent: 'Security Reviewer', order: 3, enabled: true }],
    body: `# Lethal trifecta

Flag a change when the same code path combines all three:

1. Access to private data (database rows, files, secrets).
2. Exposure to untrusted content (user input, web pages, issue text).
3. A way to communicate externally (HTTP request, email, webhook).

List which of the three components each file contributes.`,
  },
  {
    name: 'phantom-api-gate',
    description: 'Detects imports of functions/modules that do not exist in the repository.',
    type: 'security',
    source: 'imported_file',
    enabled: false,
    links: [{ agent: 'Security Reviewer', order: 4, enabled: false }],
    body: `# Phantom API gate

Flag an import or call to a function, method or module that cannot be found in the repository or its declared dependencies. Hallucinated APIs often look plausible; verify the symbol exists before accepting it.`,
  },
  {
    name: 'test-coverage-nudge',
    description: 'Suggests tests when new branches lack coverage.',
    type: 'custom',
    source: 'manual',
    enabled: true,
    links: [
      { agent: 'Security Reviewer', order: 5, enabled: false },
      { agent: 'Test Quality Reviewer', order: 2, enabled: true },
    ],
    body: `# Test coverage nudge

When the diff adds a conditional branch, an error path or a new exported function without a matching test change, suggest one concrete test case. Use SUGGESTION severity.`,
  },
  {
    name: 'test-branch-coverage',
    description: 'Checks that every branch the diff adds is exercised by a test, not just the happy path.',
    type: 'rubric',
    source: 'manual',
    enabled: true,
    links: [{ agent: 'Test Quality Reviewer', order: 0, enabled: true }],
    body: `# Test branch coverage

List every branch the diff adds (if/else arms, switch cases, early returns, catch blocks) and name the test that covers each one.

## Error paths
- Does a test exercise the catch block or error return, not just the success case?
- Is a thrown/rejected error asserted on (type, message, or code), not merely swallowed?

## Fallback operands
- For every \`??\` or \`||\` used as a default, is there a test where the left-hand side is nullish/falsy so the fallback actually runs?

## Happy-path-only tests
- A test suite that only drives the success path counts as an uncovered-branch finding. Name the specific missing case(s) (e.g. "no test drives the \`items.length === 0\` branch", "the \`??\` fallback on line 42 is never exercised").`,
  },
  {
    name: 'test-double-smells',
    description: 'Checklist for mocks/stubs/fakes that make a test pass without testing anything.',
    type: 'convention',
    source: 'manual',
    enabled: true,
    links: [{ agent: 'Test Quality Reviewer', order: 1, enabled: true }],
    body: `# Test double smells

Check new or changed tests against this checklist:

- **Mocking the unit under test.** The thing the test claims to verify is itself mocked or stubbed out.
- **Interaction-only assertions.** The test asserts that a mock was called (\`toHaveBeenCalled\`/\`toHaveBeenCalledWith\`) instead of asserting on the observable output or state the call should produce.
- **Fakes that never fail.** A fake/stub always returns the success case and has no path to simulate an error or edge case the real dependency can produce.
- **Drifted mock signatures.** A mock's shape (args, return type, fields) no longer matches the real dependency it stands in for.
- **No assertion at all.** The test runs code but never asserts anything, so it can't fail.
- **Disabled tests.** \`.skip\` or \`.only\` left in the diff.
- **Tautological expectations.** The expected value is computed with the same logic/formula as the implementation, so the test passes regardless of whether the implementation is correct.`,
  },
];
