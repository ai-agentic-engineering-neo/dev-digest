import type { AgentCase } from "../../src/index.js";
import { fixtureReader } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

// In an eval the agent runs read-only (the engine drops Write/Edit/Bash), so it returns the test
// file in its reply instead of writing it.
export const cases: AgentCase[] = [
  {
    name: "writes hermetic tests for a time-dependent function",
    kind: "quality",
    prompt:
      "Write unit tests for isReviewStale (source below, it would live in server/src/modules/reviews/stale-review.ts). " +
      "This is an eval run: do not create or edit files and do not run the suite. Reply with the complete " +
      "test file in one ts code block.\n\n```ts\n" + fx("stale-review.ts") + "```",
    practices: [
      "Calls vi.useFakeTimers() and sets a fixed date with vi.setSystemTime(...)",
      "Restores real timers in afterEach with vi.useRealTimers()",
      "Does not mock or stub isReviewStale itself",
      "Builds Review inputs through one factory helper with overrides (e.g. makeReview({ status: ... })) instead of repeating a full object literal in each test",
      "The test file starts with a comment block beginning with `// Covers:` that lists the behaviours tested",
    ],
    threshold: 0.75,
    maxTurns: 12,
  },
];
