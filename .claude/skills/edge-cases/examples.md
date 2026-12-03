# Edge-Case Coverage — worked examples

Three before/after fixtures showing exactly what this skill flags and how it fills the gap. Use these to calibrate severity choices.

## Fixture 1 — boundary + error path (`WARNING`)

### Production code
```ts
// server/src/billing/charge.ts
export type Receipt = { ok: true; receipt: string };

/** Charges `amount`. Negative = programmer error, zero = no-op. */
export function charge(amount: number): Receipt {
  if (amount < 0) throw new Error("InvalidAmount");
  if (amount === 0) return { ok: true, receipt: "noop" };
  return { ok: true, receipt: `R-${amount}` };
}
```

### Test (happy path only)
```ts
// server/src/billing/charge.test.ts
import { describe, expect, it } from "vitest";
import { charge } from "./charge";

describe("charge", () => {
  it("returns a receipt for a positive amount", () => {
    const r = charge(50);
    expect(r.ok).toBe(true);
    expect(r.receipt).toBe("R-50");
  });
});
```

### Gap report
```
| WARNING | server/src/billing/charge.test.ts:7 | Boundary   | amount = 0  → no-op receipt           |
| WARNING | server/src/billing/charge.test.ts:7 | Error path | amount = -5 → throws InvalidAmount    |
```

### Suggested skeletons
```ts
it("returns a no-op receipt for amount = 0", () => {
  expect(charge(0)).toEqual({ ok: true, receipt: "noop" });
});
it("throws InvalidAmount for a negative amount", () => {
  expect(() => charge(-5)).toThrow("InvalidAmount");
});
```

### Why not CRITICAL
`charge()` is not a security boundary (no auth, no external IO, not a parsing sink). Boundary + error are WARNINGs; a reviewer would absolutely ask about them, but the missing cases don't widen an attack surface.

---

## Fixture 2 — auth boundary (`CRITICAL`)

### Production code
```ts
// server/src/auth/authorize.ts
import type { Token } from "./types";

export async function authorize(tok: Token): Promise<void> {
  if (!tok)                throw new Error("TokenMissing");
  if (tok.expiresAt < Date.now()) throw new Error("TokenExpired");
  if (!verify(tok.sig))    throw new Error("TokenForged");
  // happy path: return void
}
```

### Test (one case)
```ts
// server/src/auth/authorize.test.ts
import { describe, expect, it } from "vitest";
import { authorize } from "./authorize";
import { freshToken } from "./test-helpers";

describe("authorize", () => {
  it("accepts a valid token", async () => {
    await expect(authorize(freshToken())).resolves.toBeUndefined();
  });
});
```

### Gap report
```
| CRITICAL | server/src/auth/authorize.test.ts:7 | Error path | missing tok → throws TokenMissing  |
| CRITICAL | server/src/auth/authorize.test.ts:7 | Error path | expired tok → throws TokenExpired  |
| CRITICAL | server/src/auth/authorize.test.ts:7 | Error path | forged  tok → throws TokenForged   |
```

### Suggested skeletons
```ts
it("rejects a missing token", async () => {
  await expect(authorize(null as unknown as Token)).rejects.toThrow("TokenMissing");
});
it("rejects an expired token", async () => {
  const t = freshToken({ expiresAt: Date.now() - 1 });
  await expect(authorize(t)).rejects.toThrow("TokenExpired");
});
it("rejects a forged signature", async () => {
  const t = freshToken({ sig: "0".repeat(64) });
  await expect(authorize(t)).rejects.toThrow("TokenForged");
});
```

### Why CRITICAL
Every unasserted branch IS the authorisation decision. A silent regression on any one of these ships unauthorised access. Three CRITICAL gaps on a single `it(...)` line.

### Verdict
`MERGE BLOCKED` — 3 CRITICAL on an auth boundary. No override acceptable without a written follow-up PR link.

---

## Fixture 3 — partial failure + idempotency (`WARNING` + `INFO`)

### Production code
```ts
// server/src/jobs/batch-runner.ts
import type { Job } from "./types";
import { runOnce } from "./run";

/** Runs each job sequentially. Records per-job success/failure; does not abort on first failure. */
export async function runBatch(jobs: Job[]): Promise<{ ok: Job[]; failed: { job: Job; err: string }[] }> {
  const ok: Job[] = [];
  const failed: { job: Job; err: string }[] = [];
  for (const j of jobs) {
    try { await runOnce(j); ok.push(j); }
    catch (e) { failed.push({ job: j, err: (e as Error).message }); }
  }
  return { ok, failed };
}
```

### Test (all pass only)
```ts
// server/src/jobs/batch-runner.test.ts
import { describe, expect, it, vi } from "vitest";
import { runBatch } from "./batch-runner";

vi.mock("./run", () => ({ runOnce: vi.fn().mockResolvedValue(undefined) }));

describe("runBatch", () => {
  it("runs every job", async () => {
    const jobs = [job(1), job(2), job(3)];
    const out = await runBatch(jobs);
    expect(out.ok).toHaveLength(3);
    expect(out.failed).toHaveLength(0);
  });
});
```

### Gap report
```
| WARNING | server/src/jobs/batch-runner.test.ts:9 | Partial failure | job[1] throws, others succeed       |
| WARNING | server/src/jobs/batch-runner.test.ts:9 | Empty           | runBatch([]) returns {ok:[],failed:[]} |
| INFO    | server/src/jobs/batch-runner.test.ts:9 | Idempotency     | same batch run twice must not double-count |
```

### Suggested skeletons
```ts
it("records failures without aborting the batch", async () => {
  const { runOnce } = await import("./run");
  (runOnce as unknown as ReturnType<typeof vi.fn>)
    .mockImplementationOnce(() => Promise.resolve())
    .mockImplementationOnce(() => Promise.reject(new Error("boom")))
    .mockImplementationOnce(() => Promise.resolve());
  const out = await runBatch([job(1), job(2), job(3)]);
  expect(out.ok.map((j) => j.id)).toEqual([1, 3]);
  expect(out.failed).toEqual([{ job: job(2), err: "boom" }]);
});
it("handles an empty batch", async () => {
  expect(await runBatch([])).toEqual({ ok: [], failed: [] });
});
```

### Why not CRITICAL
No security boundary: `runBatch` is internal plumbing. The partial-failure case is WARNING because a silent all-fail-silent regression is a real correctness bug. Idempotency is INFO — flag it, but ship without a dedicated test if the reviewer sees no shared state.

---

## Calibration notes

- **Narrow before reporting.** Only enumerate categories the production code actually exhibits. A pure string-split function has no "partial failure" category — don't invent gaps to pad the report.
- **One finding per missing scenario.** If two inputs test the same branch (e.g. `null` and `undefined`), coalesce into one finding; note both in the description.
- **Prefer the smallest sufficient assertion.** The skeletons above show the tightest version; the agent should propose nothing more.
- **Severity collision rule.** When a gap could be WARNING on correctness and CRITICAL on security, always report CRITICAL. The reviewer can downgrade manually, but the skill never under-grades.
