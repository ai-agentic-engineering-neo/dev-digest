import type { ConventionCategory } from '@devdigest/shared';

/**
 * Demo conventions for `acme/payments-api` (mirrors the Conventions Lab
 * design). The real extraction flow clones the repo and samples real files —
 * not available here since the seeded repo has `clonePath: null` — so these
 * are hand-written, plausible-looking fixtures, same as the rest of this
 * seed's demo data (PR #482, the sample review/findings, the skills). All
 * three start in `pending` status so the demo shows an unreviewed scan.
 */

export const SEED_CONVENTION_SCAN = {
  sampleFileCount: 42,
  sourceSha: null as string | null,
  model: 'seed',
};

export interface SeedConventionCandidate {
  rule: string;
  category: ConventionCategory;
  evidencePath: string;
  evidenceStartLine: number;
  evidenceEndLine: number;
  evidenceSnippet: string;
  confidence: number;
}

export const SEED_CONVENTIONS: SeedConventionCandidate[] = [
  {
    rule: 'Repository classes are named `<Thing>Repository`, never `<Thing>Repo` or `<Thing>Store`.',
    category: 'naming',
    evidencePath: 'src/modules/payments/repository.ts',
    evidenceStartLine: 1,
    evidenceEndLine: 6,
    evidenceSnippet: `export class PaymentsRepository {
  constructor(private db: Db) {}

  async findById(id: string) {
    return this.db.select().from(payments).where(eq(payments.id, id));
  }`,
    confidence: 0.92,
  },
  {
    rule: 'Catch blocks re-throw a typed `AppError` (with a stable `code`); never swallow an error silently.',
    category: 'error-handling',
    evidencePath: 'src/modules/payments/service.ts',
    evidenceStartLine: 41,
    evidenceEndLine: 49,
    evidenceSnippet: `try {
  await this.gateway.charge(intent);
} catch (err) {
  throw new AppError('payments.charge_failed', {
    cause: err,
    intentId: intent.id,
  });
}`,
    confidence: 0.85,
  },
  {
    rule: 'Route handlers delegate to `service.ts`; business logic never lives directly in `routes.ts`.',
    category: 'structure',
    evidencePath: 'src/modules/payments/routes.ts',
    evidenceStartLine: 14,
    evidenceEndLine: 20,
    evidenceSnippet: `app.post('/payments/:id/refund', async (req, reply) => {
  const result = await paymentsService.refund(req.params.id, req.body);
  return reply.send(result);
});`,
    confidence: 0.78,
  },
];
