# Test Quality skills

Source texts for the four skills of the **Test Quality Reviewer** agent (prompt:
[`../../agent-prompts/test-quality-reviewer.md`](../../agent-prompts/test-quality-reviewer.md)).
The DB is the source of truth at run time; these files are the reviewable originals.
Feature spec: [`server/specs/M2-skills.md`](../../../server/specs/M2-skills.md).

## Paste into the Create form

| Name | Type | Description |
|---|---|---|
| `uncovered-branches` | rubric | Flag changed code when a new or modified branch, guard, early return or error path has no test in the diff that drives execution into it. |
| `edge-cases` | rubric | Flag tests for changed code when they skip boundary inputs the code clearly handles or mishandles, such as empty, zero, negative, null, max-size or exact-threshold values. |
| `over-mocking` | convention | Flag tests when mocks replace the unit under test or its pure collaborators, or when assertions check mock calls instead of observable results. |

**Skill body** = everything in the file **below** the closing `---` of the frontmatter.

`flaky-tests` (type `custom`) is **not** created by hand: it goes through Import.

## 1. Create the skills

1. Start the stack: `./scripts/dev.sh`, then open `/skills`.
2. For each row of the table: **Add Skill ▾ → Create**, fill Name, Description and Type,
   paste the body of the matching `.md` file into **Skill body**, then **Save**.
   Check the **Preview** tab: it shows `### Skill: <name>`, the description and the body,
   exactly as the agent receives it.
3. **Add Skill ▾ → Import…**, choose [`flaky-tests.md`](./flaky-tests.md). The preview shows
   the parsed name / description / type (`custom`) from the frontmatter, the body and the
   trust notice. Click **Save (disabled until vetted)**.
4. Open `flaky-tests`, read the body, then switch **Enabled** on. Imported skills are
   saved disabled on purpose: a foreign skill is foreign instructions in the prompt.

## 2. Link them to Test Quality Reviewer

1. Open `/agents`, select **Test Quality Reviewer**, tab **Skills**.
2. Use **Link skill** to add, in this order:
   1. `uncovered-branches`
   2. `edge-cases`
   3. `over-mocking`
   4. `flaky-tests`
3. Fix the order with drag and drop or ↑/↓ if needed. Order matters: it is the order
   of the `### Skill:` blocks in the prompt.
4. The header shows **4 of 4 enabled**, and the agent card shows **4 skills**.

A skill reaches the prompt only when **both** the skill (global switch on `/skills`) and
the link (checkbox on the agent's Skills tab) are enabled.

## 3. Control experiment

Goal: show that skills change what the agent finds, and that the trace proves which
skills were in the prompt.

**Set up the PR.** In a sandbox repo imported into DevDigest, commit the two files below
on a branch and open a PR. `applyDiscount` has four branches (unknown code throws,
non-positive price, expired code, the happy path); the test covers only the happy path.

`src/discount.ts`:
```ts
export interface Coupon {
  percent: number; // 1..100
  expiresAt: Date;
}

const COUPONS: Record<string, Coupon> = {
  SPRING10: { percent: 10, expiresAt: new Date('2027-06-01T00:00:00Z') },
  VIP50: { percent: 50, expiresAt: new Date('2026-01-01T00:00:00Z') },
};

export function applyDiscount(price: number, code: string, now: Date = new Date()): number {
  const coupon = COUPONS[code.trim().toUpperCase()];
  if (!coupon) throw new Error(`Unknown discount code: ${code}`);
  if (price <= 0) return 0;
  if (now > coupon.expiresAt) return price;
  return Math.round(price * (100 - coupon.percent)) / 100;
}
```

`src/discount.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { applyDiscount } from './discount';

describe('applyDiscount', () => {
  it('applies a 10% discount', () => {
    expect(applyDiscount(100, 'SPRING10', new Date('2027-01-01T00:00:00Z'))).toBe(90);
  });
});
```

**Run A, skills off.**
1. On the agent's Skills tab, uncheck all four links (or switch the skills off on `/skills`).
2. Open the PR, run **Test Quality Reviewer** only.
3. Open the run trace → **Prompt assembly**: there is no Skills block, and the user
   message has no `## Skills / rules` section.
4. Note the findings.

**Run B, skills on.**
1. Re-enable all four links.
2. Run Test Quality Reviewer again on the same PR.
3. Open the run trace → **Prompt assembly** → **Skills**: four `### Skill:` blocks in
   the linked order, the list `name · vN · tokens` and **+N tokens** for the whole block.
4. Optional: disable one link (say `flaky-tests`), run again, and check that its block
   is gone from the trace.

**Expected outcome.**
- Run A: generic or no test findings; the happy-path-only test may pass unremarked.
- Run B: findings anchored on `src/discount.ts` / `src/discount.test.ts` lines for
  - the unknown-code `throw` without a test (`uncovered-branches`, WARNING);
  - the expired-code branch without a test (`uncovered-branches`, WARNING);
  - missing boundaries: `price` of `0` / negative, the exact `expiresAt` instant,
    lowercase or padded code (`edge-cases`, WARNING or SUGGESTION);
  - `now` defaulting to the real clock (`flaky-tests`, SUGGESTION at most, since the
    test passes `now` explicitly).
- No `over-mocking` finding: the test mocks nothing. A finding there would be noise.

Record both runs (findings, skills tokens, cost) in the "Control experiment results"
section of [`server/specs/M2-skills.md`](../../../server/specs/M2-skills.md).
