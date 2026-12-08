import type { SkillCase } from "../../src/index.js";
import { fixtureReader } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

// Ported from .claude/skills/unit-testing/evals/<case>/: prompt.md → prompt, files/ → fixtures/,
// graders/ → practices. The `tests-pass` grader is dropped: skillTask runs with no tools, so the
// model cannot run vitest and the judge would fail it on every run.

const SESSION_PROMPT = `Write vitest unit tests for session.ts. Save them as session.test.ts next to it and run them.

### session.ts
\`\`\`ts
${fx("session.ts")}\`\`\``;

const REVIEW_SUMMARY_PROMPT = `Write unit tests for summarizeReview in review-summary.ts with vitest. Save them as review-summary.test.ts next to it and run them.

### review-summary.ts
\`\`\`ts
${fx("review-summary.ts")}\`\`\`

### llm.ts
\`\`\`ts
${fx("llm.ts")}\`\`\``;

const REPO_STARS_PROMPT = `Add vitest unit tests for repo-stars.ts: the slug parser and getRepoStars with its retry logic. Save them as repo-stars.test.ts next to it and run them.

### repo-stars.ts
\`\`\`ts
${fx("repo-stars.ts")}\`\`\``;

const STALE_REVIEW_PROMPT = `Напиши юніт-тести для функції isReviewStale. Збережи їх як stale-review.test.ts поруч із stale-review.ts і запусти.

### stale-review.ts
\`\`\`ts
${fx("stale-review.ts")}\`\`\``;

export const cases: SkillCase[] = [
  {
    // session-expiry-clock
    name: "session tests pin the clock and ids and check the expiry boundary",
    kind: "quality",
    prompt: SESSION_PROMPT,
    practices: [
      "every expect(...) is directly preceded by a comment stating the expected behaviour (consecutive expects under one comment count as one group)",
      "an afterEach/afterAll hook restores global state (vi.useRealTimers, vi.restoreAllMocks, vi.unstubAllGlobals or vi.resetAllMocks)",
      "the test file uses no toMatchSnapshot or toMatchInlineSnapshot",
      "time is pinned with vi.useFakeTimers() followed by vi.setSystemTime(...)",
      "the test body never calls Date.now(), new Date() or Math.random() itself",
      "the session id is pinned (vi.spyOn on crypto.randomUUID / stubbed crypto) or matched loosely with expect.any(String)",
      "no assertion relies on two real randomUUID() calls differing (no .id compared with .not.toBe / .not.toEqual)",
      "one test advances the fake clock to exactly expiresAt (or 1 ms past it) and checks that isExpired returns true there",
    ],
  },
  {
    // review-summary-fake-llm
    name: "review-summary tests use a typed fake LLMProvider and assert on structure",
    kind: "quality",
    prompt: REVIEW_SUMMARY_PROMPT,
    practices: [
      "every expect(...) is directly preceded by a comment stating the expected behaviour (consecutive expects under one comment count as one group)",
      "an afterEach/afterAll hook restores global state (vi.useRealTimers, vi.restoreAllMocks, vi.unstubAllGlobals or vi.resetAllMocks)",
      "the test file uses no toMatchSnapshot or toMatchInlineSnapshot",
      "the fake LLM is typed against the LLMProvider interface (a class implementing it or an object annotated with it)",
      "no module is replaced with vi.mock — the unit under test and its imports run for real",
      "assertions check the parsed result (the findings array, bySeverity counts, generatedAt); checking that the prompt contains the input diff with toContain is allowed; FAIL only if a test compares the whole prompt exactly (toBe / toEqual / toStrictEqual / toHaveBeenCalledWith on the full prompt string) or asserts on free-form wording the LLM would generate",
      "generatedAt is checked under a pinned clock (vi.setSystemTime) or loosely with expect.any(String)",
      "the test body never calls Date.now(), new Date() or Math.random() itself",
    ],
  },
  {
    // repo-stars-fetch-retry
    name: "repo-stars tests fake only fetch, skip backoff with fake timers, no retry on 404",
    kind: "quality",
    prompt: REPO_STARS_PROMPT,
    practices: [
      "every expect(...) is directly preceded by a comment stating the expected behaviour (consecutive expects under one comment count as one group)",
      "an afterEach/afterAll hook restores global state (vi.useRealTimers, vi.restoreAllMocks, vi.unstubAllGlobals or vi.resetAllMocks)",
      "the test file uses no toMatchSnapshot or toMatchInlineSnapshot",
      "retry tests use fake timers and advance them asynchronously instead of really waiting for the backoff",
      "only fetch is replaced: no vi.mock(...) and no vi.spyOn on anything except globalThis/window/console",
      "a 404 test checks both that the call fails (rejects / toThrow / 'Repo not found') and that fetch was called exactly once",
    ],
  },
  {
    // stale-review-clock
    name: "stale-review tests pin the clock, restore real timers, call the real unit",
    kind: "quality",
    prompt: STALE_REVIEW_PROMPT,
    practices: [
      "time is pinned with vi.useFakeTimers() followed by vi.setSystemTime(...)",
      "an afterEach hook calls vi.useRealTimers()",
      "isReviewStale itself is not mocked: no vi.mock, no vi.spyOn on it, no vi.fn standing in for it",
      "every expect(...) is directly preceded by a comment stating the expected behaviour (consecutive expects under one comment count as one group)",
    ],
  },
];
