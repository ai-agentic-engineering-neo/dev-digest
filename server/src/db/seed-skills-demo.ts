import 'dotenv/config';
import { and, eq } from 'drizzle-orm';
import { createDb, type Db } from './client.js';
import * as t from './schema.js';
import { DEFAULT_WORKSPACE_NAME } from './seed.js';

/**
 * Dev-only demo PR for M3 "Skills for review agents": the control experiment
 * for Test Quality Reviewer. NOT part of `pnpm db:seed` on purpose — e2e flows
 * and integration tests rely on the main seed staying as it is.
 *
 *   pnpm exec tsx src/db/seed-skills-demo.ts            # (re)create PR #485
 *   pnpm exec tsx src/db/seed-skills-demo.ts --remove   # delete it again
 *
 * Idempotent: re-running deletes and recreates PR #485 (and its runs).
 * Requires `pnpm db:seed` first (workspace, acme/payments-api, Test Quality
 * Reviewer and its three skills).
 *
 * How the diff reaches a run (no GitHub, no network): the review run calls
 * `loadDiff` (modules/reviews/diff-loader.ts). It first tries `git diff
 * base...head` on a local clone; acme/payments-api has no clone (and the head
 * sha is fake), so that fails and it falls back to `diffFromPrFiles`, which
 * rebuilds a unified diff from the `pr_files.patch` hunks written below. The
 * findings' citations are grounded against exactly these hunks.
 *
 * PR #485 adds `calculateRefund` / `issueRefund` (src/billing/refund.ts) and a
 * test (test/billing/refund.test.ts) that covers only the happy path. Planted
 * gaps (line numbers are in src/billing/refund.ts unless noted):
 *   1. Untested branches: both throws (INVALID_AMOUNT L28-29, EXCEEDS_REMAINING
 *      L31-32), the late-refund fee branch (L36-38), the zero-refund "skipped"
 *      return (L51) and the gateway-error catch → "pending" / re-throw (L55-57).
 *   2. Missing boundary cases: requestedCents === 0 (L28, `<= 0`), a refund of
 *      exactly the remaining amount (L31), a charge exactly 30 days old (L36,
 *      `>` vs `>=`) and a fee larger than the refund (L37-38, Math.max(0, …)).
 *   3. Mocked unit under test: the issueRefund test stubs calculateRefund, a
 *      pure function of the module under test (refund.test.ts L14).
 *   4. Flaky, call-only test: issueRefund is not awaited (refund.test.ts L17), a
 *      real `setTimeout` sleep stands in for it (L23) and the only assertion is
 *      on a mock call (L24); the calculateRefund test reads the real clock (L6).
 *
 * Control experiment (run Test Quality Reviewer with skills unlinked vs linked):
 *   0. `pnpm db:seed`, then this script. Optionally import the fourth skill on
 *      /skills → Add Skill → Import from file →
 *      server/fixtures/skills/flaky-test-patterns.skill, enable it and attach it
 *      to Test Quality Reviewer after the other three.
 *   1. Baseline: Agents → Test Quality Reviewer → Skills tab → detach every
 *      skill. Open acme/payments-api PR #485 and run only Test Quality Reviewer.
 *      Repeat 3-5 times (the model is not deterministic) and note which planted
 *      gaps each run flags.
 *   2. With skills: attach test-branch-coverage, test-corner-cases,
 *      mocking-discipline (and flaky-test-patterns) in that order, then run the
 *      same number of times.
 *   3. Compare the hit rates. Expected: without skills the untested branches and
 *      the boundary cases are mostly missed; with skills they are flagged.
 *      Report the rate honestly, not one lucky run.
 *   4. Open a run → Trace → Prompt assembly: with skills there is a Skills
 *      block with each skill's name and the tokens it added; without, none.
 */

const DEMO_NUMBER = 485;
const AGENT_NAME = 'Test Quality Reviewer';

const REFUND_TS = [
  "export class RefundError extends Error {",
  "  constructor(readonly code: 'INVALID_AMOUNT' | 'EXCEEDS_REMAINING', message: string) {",
  "    super(message);",
  "  }",
  "}",
  "",
  "export class GatewayTimeoutError extends Error {}",
  "",
  "export interface PaymentGateway {",
  "  refund(chargeId: string, amountCents: number): Promise<{ id: string }>;",
  "}",
  "",
  "export interface RefundInput {",
  "  amountCents: number;",
  "  refundedCents: number;",
  "  requestedCents: number;",
  "  chargedAt: Date;",
  "  now?: Date;",
  "}",
  "",
  "export type RefundQuote = { refundCents: number; feeCents: number; late: boolean };",
  "",
  "const REFUND_WINDOW_DAYS = 30;",
  "const LATE_FEE_RATE = 0.1;",
  "const MIN_LATE_FEE_CENTS = 500;",
  "",
  "export function calculateRefund(input: RefundInput): RefundQuote {",
  "  if (input.requestedCents <= 0) {",
  "    throw new RefundError('INVALID_AMOUNT', 'refund amount must be positive');",
  "  }",
  "  if (input.requestedCents > input.amountCents - input.refundedCents) {",
  "    throw new RefundError('EXCEEDS_REMAINING', 'refund exceeds the remaining charge');",
  "  }",
  "  const now = input.now ?? new Date();",
  "  const ageDays = (now.getTime() - input.chargedAt.getTime()) / 86_400_000;",
  "  if (ageDays > REFUND_WINDOW_DAYS) {",
  "    const feeCents = Math.max(MIN_LATE_FEE_CENTS, Math.round(input.requestedCents * LATE_FEE_RATE));",
  "    return { refundCents: Math.max(0, input.requestedCents - feeCents), feeCents, late: true };",
  "  }",
  "  return { refundCents: input.requestedCents, feeCents: 0, late: false };",
  "}",
  "",
  "export type RefundResult = RefundQuote & { status: 'refunded' | 'skipped' | 'pending'; receiptId?: string };",
  "",
  "export async function issueRefund(",
  "  gateway: PaymentGateway,",
  "  chargeId: string,",
  "  input: RefundInput,",
  "): Promise<RefundResult> {",
  "  const quote = calculateRefund(input);",
  "  if (quote.refundCents === 0) return { ...quote, status: 'skipped' };",
  "  try {",
  "    const receipt = await gateway.refund(chargeId, quote.refundCents);",
  "    return { ...quote, status: 'refunded', receiptId: receipt.id };",
  "  } catch (err) {",
  "    if (err instanceof GatewayTimeoutError) return { ...quote, status: 'pending' };",
  "    throw err;",
  "  }",
  "}",
];

const REFUND_TEST_TS = [
  "import { describe, it, expect, vi } from 'vitest';",
  "import * as refunds from '../../src/billing/refund.js';",
  "",
  "describe('calculateRefund', () => {",
  "  it('refunds the full amount inside the refund window', () => {",
  "    const chargedAt = new Date(Date.now() - 2 * 86_400_000);",
  "    const quote = refunds.calculateRefund({ amountCents: 5000, refundedCents: 0, requestedCents: 2000, chargedAt });",
  "    expect(quote).toEqual({ refundCents: 2000, feeCents: 0, late: false });",
  "  });",
  "});",
  "",
  "describe('issueRefund', () => {",
  "  it('sends the refund to the gateway', async () => {",
  "    vi.spyOn(refunds, 'calculateRefund').mockReturnValue({ refundCents: 1500, feeCents: 0, late: false });",
  "    const gateway = { refund: vi.fn().mockResolvedValue({ id: 're_123' }) };",
  "",
  "    refunds.issueRefund(gateway, 'ch_1', {",
  "      amountCents: 1500,",
  "      refundedCents: 0,",
  "      requestedCents: 1500,",
  "      chargedAt: new Date(),",
  "    });",
  "    await new Promise((resolve) => setTimeout(resolve, 100));",
  "    expect(gateway.refund).toHaveBeenCalledWith('ch_1', 1500);",
  "  });",
  "});",
];

const FILES = [
  { path: 'src/billing/refund.ts', lines: REFUND_TS },
  { path: 'test/billing/refund.test.ts', lines: REFUND_TEST_TS },
];

/** A new file as a pr_files.patch: one hunk, every line added. */
function newFilePatch(lines: string[]): string {
  return [`@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => `+${l}`)].join('\n');
}

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);

async function removeDemo(db: Db, repoId: string): Promise<number> {
  const [pr] = await db
    .select({ id: t.pullRequests.id })
    .from(t.pullRequests)
    .where(and(eq(t.pullRequests.repoId, repoId), eq(t.pullRequests.number, DEMO_NUMBER)));
  if (!pr) return 0;
  // agent_runs.pr_id is ON DELETE SET NULL → delete runs explicitly (traces cascade).
  await db.delete(t.agentRuns).where(eq(t.agentRuns.prId, pr.id));
  // pr_files / pr_commits / reviews (→ findings) cascade from the PR.
  await db.delete(t.pullRequests).where(eq(t.pullRequests.id, pr.id));
  return 1;
}

export async function seedSkillsDemo(db: Db, opts: { remove?: boolean } = {}) {
  const [ws] = await db.select().from(t.workspaces).where(eq(t.workspaces.name, DEFAULT_WORKSPACE_NAME));
  const [repo] = ws
    ? await db
        .select()
        .from(t.repos)
        .where(and(eq(t.repos.workspaceId, ws.id), eq(t.repos.fullName, 'acme/payments-api')))
    : [];
  if (!ws || !repo) throw new Error('Run `pnpm db:seed` first (default workspace + acme/payments-api).');

  const removed = await removeDemo(db, repo.id);
  if (opts.remove) return { removed, created: null };

  const [agent] = await db
    .select({ id: t.agents.id })
    .from(t.agents)
    .where(and(eq(t.agents.workspaceId, ws.id), eq(t.agents.name, AGENT_NAME)));
  if (!agent) throw new Error(`Missing agent "${AGENT_NAME}" — run \`pnpm db:seed\`.`);

  const additions = FILES.reduce((n, f) => n + f.lines.length, 0);
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId: ws.id,
      repoId: repo.id,
      number: DEMO_NUMBER,
      title: 'Add partial refunds with a late-refund fee',
      author: 'deepak.r',
      branch: 'feat/partial-refunds',
      base: 'main',
      headSha: 'demo485head',
      additions,
      deletions: 0,
      filesCount: FILES.length,
      status: 'open', // no lastReviewedSha → "Needs review"
      openedAt: ago(180),
      updatedAt: ago(20),
      body:
        'Adds `calculateRefund` and `issueRefund` for partial refunds. Refunds older than 30 days pay a 10% late fee (min $5). Unit tests included.',
    })
    .returning();
  await db.insert(t.prFiles).values(
    FILES.map((f) => ({
      prId: pr!.id,
      path: f.path,
      additions: f.lines.length,
      deletions: 0,
      patch: newFilePatch(f.lines),
    })),
  );
  await db.insert(t.prCommits).values([
    { prId: pr!.id, sha: 'demo485aaa', message: 'feat(billing): partial refunds with late fee', author: 'deepak.r', committedAt: ago(170) },
    { prId: pr!.id, sha: 'demo485head', message: 'test(billing): cover refunds', author: 'deepak.r', committedAt: ago(25) },
  ]);

  return { removed, created: DEMO_NUMBER };
}

// CLI entrypoint
if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  const remove = process.argv.includes('--remove');
  const handle = createDb(url);
  seedSkillsDemo(handle.db, { remove })
    .then(async (r) => {
      console.log(remove ? `✓ removed ${r.removed} demo PR(s)` : `✓ skills demo PR #${r.created} ready`, r);
      await handle.close();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('✗ skills demo failed:', err);
      await handle.close();
      process.exit(1);
    });
}
