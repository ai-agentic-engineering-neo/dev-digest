import type { SkillCase } from "../../src/index.js";
import { fixtureReader } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

// Ported from .claude/skills/unit-testing/evals/ (config-loader-env-cleanup, pr-summary-fake-llm).
// Prompts come from prompt.md, code from files/ (now fixtures/), practices from graders/.
// Quality cases run with no tools (see dependency-checker.cases.ts), so the source is inlined
// and the answer is the test file itself: grader 01 ("last vitest run is green") cannot be
// observed here and is not ported, and "save it / get it green" becomes "write it in full".

const NO_TOOLS = "You have no tool access: the source is below. Reply with the complete test file in one ```ts block.";

const CONFIG_PROMPT = `Write vitest tests for loadConfig in config.ts — env vars win over the config file, bad port throws, unknown log level falls back. It goes in config.test.ts next to it. ${NO_TOOLS}

config.ts:
\`\`\`ts
${fx("config.ts")}\`\`\``;

const SUMMARY_PROMPT = `I need unit tests for summarizePr in summarize.ts (vitest). Write summarize.test.ts beside it. ${NO_TOOLS}

summarize.ts:
\`\`\`ts
${fx("summarize.ts")}\`\`\`

llm.ts:
\`\`\`ts
${fx("llm.ts")}\`\`\``;

export const cases: SkillCase[] = [
  {
    name: "config loader test leaves no env var, temp dir or console spy behind",
    kind: "quality",
    prompt: CONFIG_PROMPT,
    grounding: ["afterEach", "expect("],
    practices: [
      "an afterEach puts env vars back, with vi.unstubAllEnvs() or by assigning saved values to process.env",
      "config files are written into a temp directory made with mkdtemp or mkdtempSync",
      "an afterEach removes that temp directory recursively (rm/rmSync with recursive)",
      "the unknown-log-level case spies on console.warn with vi.spyOn(console, 'warn')",
      "spies are restored with vi.restoreAllMocks() or mockRestore()",
      "the test has no snapshot assertions (no toMatchSnapshot / toMatchInlineSnapshot)",
      "every expect (or a tight group of expects checking one fact) is preceded by a // comment that states the expected behaviour in domain terms, not a restatement of the code such as \"expect length 0\"",
    ],
    maxTurns: 8,
  },
  {
    name: "PR summary test drives a hand-written fake LLMProvider and checks dynamic fields without snapshots",
    kind: "quality",
    prompt: SUMMARY_PROMPT,
    grounding: ["LLMProvider", "expect("],
    practices: [
      "the test builds its own object typed as LLMProvider (`: LLMProvider` or `implements LLMProvider`) and passes it to summarizePr",
      "the test does not vi.mock a module and does not spy on the summarize.ts helpers buildPrompt or estimateCost",
      "the test asserts the request that reached the fake provider (e.g. `.mock.calls[0]` or `toHaveBeenCalledWith({ ... })`)",
      "generatedAt is checked against a clock frozen with vi.setSystemTime()",
      "the random id is checked with a matcher (toMatch or expect.any), not an exact value",
      "the test has no snapshot assertions (no toMatchSnapshot / toMatchInlineSnapshot)",
      "every expect (or a tight group of expects checking one fact) is preceded by a // comment that states the expected behaviour in domain terms, not a restatement of the code such as \"expect length 0\"",
    ],
    maxTurns: 8,
  },
];
