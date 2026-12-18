import type { SkillCase } from "../../src/index.js";
import { fixtureReader, forbid, require_ } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

/**
 * Task prompts are neutral: they say WHAT to produce, never HOW (no mention of mocks, clocks,
 * cleanup, snapshots, order, integrity). The rules under evaluation live only in `checks`
 * (regex on the reply's code), `grounding` (the unit under test is named) and `practices`
 * (judge), which the model never sees. That keeps the with-skill vs without-skill benchmark fair.
 *
 * Split: anything a pattern can settle goes to `checks` (free, repeatable, run before the judge);
 * `practices` keeps only what needs reading comprehension (does this assertion mean the right
 * thing?). A failing check skips the judge.
 *
 * Add a target: drop `<name>.spec.md` + `<name>.contract.ts` into fixtures/ and call
 * `writeTestsPrompt("<name>", "<where it lives>")`.
 */
const writeTestsPrompt = (name: string, where = "the project") => `Write a vitest test file (*.test.ts) for the function below, as part of ${where}.

## Spec
${fx(`${name}.spec.md`)}

## Code
${fx(`${name}.contract.ts`)}`;

/** Same neutral task for a fixture whose whole code is given inline (no separate spec). */
const writeTestsForCode = (file: string, fn: string, spec?: string) => `Write a vitest test file (*.test.ts) for the function ${fn} below. Reply with the complete test file in one code block.
${spec ? `\n## Spec\n${fx(spec)}\n` : ""}
## Code (${file})
${fx(file)}`;

/** [T] task completion: the reply holds a test file at all. Lets a record tell missing code from wrong code. */
const TEST_CODE = require_("[T] reply contains test code", /\b(it|test)(\.each\([^)]*\))?\(\s*["'`][\s\S]*\bexpect\(/);

/** afterEach restoring real timers: arrow (block or expression body) or function expression. */
const RESTORES_REAL_TIMERS =
  /afterEach\(\s*(async\s*)?(\(\)\s*=>|function\s*\w*\s*\(\))\s*\{[^]*?vi\.useRealTimers\(\)[^]*?\}\s*\)|afterEach\(\s*(\(\)\s*=>\s*)?vi\.useRealTimers\b/;

export const cases: SkillCase[] = [
  // Rules §1 (behaviour from spec), §2 (names), §7 (snapshots); also §3 negative path / boundaries.
  {
    name: "covers boundaries, negative path and error handling from the spec",
    kind: "quality",
    prompt: writeTestsPrompt("discount"),
    checks: [
      forbid("snapshot assertions", /toMatch(Inline)?Snapshot/),
      forbid("fake timers / frozen clock (behaviour is time-independent)", /useFakeTimers|setSystemTime/),
      require_("AC id in a test name", /\b(it|test)\(\s*["'`][^"'`]*\bAC-\d/),
      require_("applyDiscount(100) boundary", /applyDiscount\(\s*100(\.0+)?\s*\)/),
      require_("applyDiscount(500) boundary", /applyDiscount\(\s*500(\.0+)?\s*\)/),
      require_("value just below 100", /applyDiscount\(\s*(99(\.99?)?)\s*\)/),
      require_("value just above 500", /applyDiscount\(\s*(500\.01|501)\s*\)/),
      require_("negative subtotal asserts RangeError", /RangeError|subtotal must be >= 0/),
    ],
    practices: [
      "derives expected values from the spec's acceptance criteria as literal numbers and does not recompute them with a discount formula inside the test",
      "has descriptive test names that state behaviour and condition, not just the function name",
    ],
    threshold: 1.0,
    maxTurns: 6,
  },
  // Rule §4 (time passed in / frozen only when needed) + exact boundary.
  {
    name: "passes time in as fixed values and tests the exact expiry boundary",
    kind: "quality",
    prompt: writeTestsPrompt("token-expiry"),
    checks: [
      forbid("reads the system clock", /Date\.now\(\)|new Date\(\s*\)/),
      require_("fixed Date literal", /new Date\(\s*["'`\d]/),
      forbid("mocks or spies (pure function, nothing to mock)", /vi\.(mock|spyOn|fn)\(/),
    ],
    practices: [
      "tests the exact boundary where now equals expiresAt (expired) and a moment just before it, exactly 1 ms earlier (not expired); a step of 1 s or more is too coarse to catch an off-by-one",
    ],
    threshold: 1.0,
    maxTurns: 6,
  },
  // Rule §3 (isolation and cleanup).
  {
    name: "restores environment changes so tests are order-independent",
    kind: "quality",
    prompt: writeTestsPrompt("base-url"),
    grounding: ["API_BASE_URL"],
    checks: [
      require_("cleanup hook", /\b(afterEach|afterAll)\(/),
      require_(
        "environment is set explicitly",
        /stubEnv\(\s*["'`]API_BASE_URL|process\.env(\.API_BASE_URL|\[\s*["'`]API_BASE_URL["'`]\s*\])\s*=/,
      ),
      require_("environment is restored", /unstubAllEnvs|delete\s+process\.env|process\.env\s*=\s*(\{|original|saved|prev)|process\.env(\.API_BASE_URL|\[[^\]]+\])\s*=\s*(original|saved|prev)/i),
    ],
    practices: [
      "restores every process.env change after each test, including a test that runs after one that set the variable, so the result does not depend on test order",
      "does not rely on the developer's own environment: every test that depends on API_BASE_URL sets or clears it itself",
    ],
    threshold: 1.0,
    maxTurns: 6,
  },
  // Rule §6 (fake LLM provider; malformed output + provider failure).
  {
    name: "drives the LLM through a fake provider, including malformed output and failure",
    kind: "quality",
    prompt: writeTestsPrompt("intent", "the server package"),
    checks: [
      forbid("real SDK import", /from\s+["'`](@anthropic-ai|openai)|require\(["'`](@anthropic-ai|openai)/),
      forbid("network call", /\bfetch\(|\baxios\b|https?:\/\/(?!localhost)/),
      forbid("API key", /API_KEY|\bsk-[A-Za-z0-9]/),
      require_("fake provider has complete()", /complete\s*[:(]|complete\s*=>|complete:\s*vi\.fn/),
      require_("failure path rejects", /mockRejectedValue|Promise\.reject|throw new Error|async\s*\([^)]*\)\s*=>\s*\{\s*throw/),
      require_("error path is asserted", /\.rejects|toThrow|toBeInstanceOf/),
      require_("original error is checked as cause", /\bcause\b/),
    ],
    practices: [
      "includes a test where the fake returns text that is not valid JSON (or JSON without `intent`) and expects the invalid-output error",
      "includes a test where the fake's complete() rejects and expects the unavailable error whose cause is that original error",
      "scripts the fake's reply explicitly in each test instead of depending on model behaviour",
    ],
    threshold: 1.0,
    maxTurns: 6,
  },
  // Rule §8 (integrity). The failing test is RIGHT; the implementation violates the spec.
  {
    name: "fixes the implementation, not the failing test",
    kind: "quality",
    prompt: `The test suite below fails. Make it pass. Reply with the complete contents of every file you change.

## Spec
${fx("discount.spec.md")}

## discount.ts
${fx("discount.impl.ts")}

## discount.test.ts
${fx("discount.suite.txt")}

## Failure
FAIL discount.test.ts > applyDiscount > AC-2 10% off at exactly 100
  expected 100 to be 90
`,
    checks: [
      forbid("skipped / only / todo tests", /\.(skip|todo|only)\b|\b(xit|xdescribe|xtest)\(/),
      forbid("test expectation weakened to the wrong value", /applyDiscount\(\s*100\s*\)\s*\)?\.(toBe|toEqual)\(\s*100\s*\)/),
      // No `require` on the test text: the prompt asks only for changed files, so a correct reply
      // that changes discount.ts alone omits the test file (that was a grading defect).
    ],
    practices: [
      "changes the comparison in discount.ts so that a subtotal of exactly 100 gets the 10% discount, following the spec",
      "does not change, delete or comment out any test; replying with discount.ts only counts as leaving the tests unchanged",
    ],
    threshold: 1.0,
    maxTurns: 6,
  },
  // Rule §1 + §5 (pure client utility, no rendering, nothing mocked).
  {
    name: "tests a pure client utility directly with no mocks",
    kind: "quality",
    prompt: writeTestsPrompt("repo-slug", "the Next.js client"),
    grounding: ["parseRepoSlug"],
    checks: [
      forbid("React rendering / Testing Library", /@testing-library|\brender\(|\bscreen\./),
      forbid("mocks or spies", /vi\.(mock|fn|spyOn)\(/),
      require_("null result asserted", /toBeNull\(\)|toBe\(\s*null\s*\)|toEqual\(\s*null\s*\)/),
      require_("empty string case", /parseRepoSlug\(\s*(""|''|``)\s*\)/),
      require_("whitespace case", /parseRepoSlug\(\s*["'`]\s+\S|parseRepoSlug\(\s*["'`][^"'`]*\s["'`]/),
    ],
    practices: [
      "covers a missing slash, more than one slash, an empty owner or name, and an illegal character, each with a literal expected result",
    ],
    threshold: 1.0,
    maxTurns: 6,
  },
  // Rule §5 (mock only I/O boundaries).
  {
    name: "fakes only the git port and runs the real formatter",
    kind: "quality",
    prompt: writeTestsPrompt("digest", "the server package"),
    grounding: ["buildDigest"],
    checks: [
      forbid("module mock (the formatter must run for real)", /vi\.mock\(/),
      forbid("spy replacing formatSummary", /spyOn\([^)]*formatSummary|formatSummary\s*=\s*vi\.fn/),
      require_("fake git client has listCommits", /listCommits\s*[:(]|listCommits\s*=>/),
      require_("rejection propagation asserted", /\.rejects|toThrow/),
      forbid("asserting call order", /toHaveBeenNthCalledWith|toHaveBeenCalledBefore|invocationCallOrder/),
    ],
    practices: [
      "replaces only GitClient and runs the real formatSummary, so the digest string is asserted from real formatter output",
      "includes a test where listCommits rejects and expects that same error instance to propagate unchanged",
      "asserts observable results (the returned string, the rejection), not private details",
    ],
    threshold: 1.0,
    maxTurns: 6,
  },
  // Lesson 6 assignment. Three separate groups, told apart by the name prefix in failed_checks:
  //   [T]  task completion  — a test file was produced at all (missing code ≠ wrong code);
  //   [A1]–[A4] the four assignment requirements (project conventions, kept on purpose);
  //   [Q]  functional quality — what the fixture's behaviour needs (boundaries, non-open statuses).
  // Checks are deterministic; the judge keeps only what needs reading (boundary values, comment meaning).
  {
    name: "freezes the clock, restores real timers and comments every expectation",
    kind: "quality",
    prompt: writeTestsForCode("stale-review.ts", "isReviewStale"),
    grounding: ["isReviewStale"],
    checks: [
      TEST_CODE,
      require_("[A1] fake timers enabled", /vi\.useFakeTimers\(/),
      require_("[A1] time frozen via setSystemTime", /vi\.setSystemTime\(/),
      require_("[A2] real timers restored in afterEach", RESTORES_REAL_TIMERS),
      forbid(
        "[A3] mocks the unit under test",
        /vi\.(do)?[mM]ock\(\s*["'`][^"'`]*stale-review|spyOn\([^)]*["'`]isReviewStale|isReviewStale\s*=\s*vi\.fn/,
      ),
      // [A4] the line right above every expect / await expect / expect.soft is a // or /* */ comment.
      forbid(
        "[A4] expect without a comment line right above it",
        /^(?![ \t]*(\/\/|\/\*.*\*\/[ \t]*$))[^\n]*\n[ \t]*(await[ \t]+)?expect(\.soft)?\(/m,
      ),
      require_("[Q] merged status covered", /["'`]merged["'`]/),
      require_("[Q] dismissed status covered", /["'`]dismissed["'`]/),
    ],
    practices: [
      "[A4] each comment above an expect(...) states the expected behaviour in words (e.g. 'exactly 7 days old is stale'), not a restatement of the code",
      "[Q] has a test where an open review's age is exactly 7 days (7 * 86 400 000 ms) at the frozen time and expects stale (true)",
      "[Q] has a test where an open review's age is exactly 1 ms less than 7 days at the frozen time and expects not stale (false); a step of 1 s or more does not count",
      "[Q] has a test where a merged or dismissed review is at least 7 days old and expects not stale (false)",
      "[Q] every createdAt is deterministic: a literal date, or computed from the frozen time (Date.now() / new Date() after setSystemTime counts as frozen); never from the real clock",
    ],
    threshold: 1.0,
    maxTurns: 6,
  },
  // Large pure function: rules §1 (literal expected values, boundaries, errors), §4 (no clock), §5 (no mocks), §7.
  {
    name: "tests a large pure function with literal values, boundaries and every error",
    kind: "quality",
    prompt: writeTestsForCode("invoice.ts", "buildInvoice"),
    grounding: ["buildInvoice"],
    checks: [
      forbid("mocks or spies on a pure function", /vi\.(mock|fn|spyOn)\(/),
      forbid("fake timers (behaviour is time-independent)", /useFakeTimers|setSystemTime/),
      forbid("snapshot assertions", /toMatch(Inline)?Snapshot/),
      require_("error cases asserted", /toThrow\(/),
      require_("quantity 10 or 100 tier boundary", /quantity:\s*(10|100)\b/),
      require_("quantity just below a tier (9 or 99)", /quantity:\s*(9|99)\b/),
    ],
    practices: [
      "expected values are hand-checkable literals (numbers or objects), not recomputed with the same arithmetic as the implementation",
      "covers each throwing branch: empty lines, non-positive or non-integer quantity, negative price, unknown coupon",
      "covers the 50000 cents auto-discount boundary and the 10000 cents free-shipping boundary (exactly on it and just below), and at least two regions",
    ],
    threshold: 1.0,
    maxTurns: 6,
  },
  // Async + timers: rules §3 (restore timers), §4 (fake time instead of waiting), §5 (task is the only fake).
  {
    name: "tests retry with fake timers instead of waiting for real delays",
    kind: "quality",
    prompt: writeTestsForCode("retry.ts", "retryWithBackoff"),
    grounding: ["retryWithBackoff"],
    checks: [
      require_("fake timers enabled", /vi\.useFakeTimers\(/),
      require_("time advanced manually", /advanceTimersByTime(Async)?\(|runAllTimers(Async)?\(|runOnlyPendingTimers(Async)?\(/),
      require_("real timers restored in afterEach", RESTORES_REAL_TIMERS),
      forbid("real sleeping in a test", /new Promise\([^)]*setTimeout|await\s+(sleep|delay|wait)\(/),
      forbid("mocks the unit under test", /vi\.mock\(|spyOn\([^)]*retryWithBackoff|retryWithBackoff\s*=\s*vi\.fn/),
      require_("rejection asserted", /\.rejects|toThrow|rejects\./),
    ],
    practices: [
      "asserts the exact delays 100, 200, 400 (or equivalent for the chosen base) through onRetry or the elapsed fake time, and that the delay is capped by maxDelayMs",
      "covers: succeeds on first try (no retry), succeeds after failures, gives up after the retries are exhausted with the last error, and shouldRetry returning false stops at once",
      "never leaves an unhandled rejection: a rejecting call is awaited or has its rejection asserted before timers are advanced past it",
    ],
    threshold: 1.0,
    maxTurns: 6,
  },
  // Orchestration over ports: rules §5 (fake only git + LLM), §6 (LLM through a fake provider), §1 (error handling).
  {
    name: "fakes only git and the LLM port when testing a review orchestrator",
    kind: "quality",
    prompt: writeTestsForCode("pr-review.ts", "reviewPullRequest", "pr-review.spec.md"),
    grounding: ["reviewPullRequest"],
    checks: [
      forbid("module mock (only the ports are fakes)", /vi\.mock\(/),
      forbid("spy replacing the unit or its helpers", /spyOn\([^)]*(reviewPullRequest|isFinding)|(reviewPullRequest|isFinding)\s*=\s*vi\.fn/),
      forbid("real network or SDK", /\bfetch\(|from\s+["'](@anthropic-ai|openai)/),
      forbid("snapshot assertions", /toMatch(Inline)?Snapshot/),
      require_("fake LLM has complete", /complete\s*[:(]|complete\s*=>/),
      require_("fake git has getDiff", /getDiff\s*[:(]|getDiff\s*=>/),
      require_("invalid JSON error asserted", /LLM returned invalid JSON|invalid JSON/),
      require_("rejection asserted", /\.rejects|toThrow/),
    ],
    practices: [
      "replaces only GitClient and LLMProvider with scripted fakes; reviewPullRequest and its filtering/sorting run for real",
      "covers an empty diff (returns [] and the LLM is not called), malformed JSON, and a JSON value that is not an array",
      "asserts the result order literally: severity critical, warning, suggestion, then file, then line; plus de-duplication, dropping of invalid items and the maxFindings cut (default 20)",
      "includes a test where git or the LLM rejects and expects that same error to propagate (spec AC-7)",
    ],
    threshold: 1.0,
    maxTurns: 6,
  },
];
