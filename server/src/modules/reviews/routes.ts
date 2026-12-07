import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { RunRequest, PrIntentRecord, ApiErrorBody, SmartDiffResponse } from '@devdigest/shared';
import type { RunEvent } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { NotFoundError } from '../../platform/errors.js';
import { ReviewService } from './service.js';
import { IntentExtractor } from './intent-extractor.js';
import { buildExtractorInput } from './intent-input.js';
import { resolveFeatureModel } from '../settings/feature-models.js';
import { buildSmartDiff } from './smart-diff/service.js';

/**
 * reviews module.
 *   POST   /pulls/:id/review  {agentId} | {all:true}  → run review(s); returns runs
 *   GET    /runs/:id/events                            → SSE stream of RunEvent (replay-first)
 *   GET    /runs/:id/trace                             → the single-document RunTrace
 *   GET    /pulls/:id/reviews                          → persisted reviews + findings for a PR
 *   POST   /findings/:id/(accept|dismiss)              → finding actions
 */
const FINDING_ACTIONS = ['accept', 'dismiss'] as const;
export default async function reviewsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new ReviewService(container);

  // ---- Run a review (manual trigger) -------------------------------
  // Tight per-route limit: each call can fan out to expensive LLM runs.
  // Body stays a tolerant manual parse (both fields optional; empty body is OK).
  app.post(
    '/pulls/:id/review',
    { schema: { params: IdParams }, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req) => {
    const { workspaceId } = await getContext(container, req);
    const body = RunRequest.parse(req.body ?? {});
    const targets = await service.resolveTargets(workspaceId, {
      ...(body.agentId !== undefined ? { agentId: body.agentId } : {}),
      ...(body.all !== undefined ? { all: body.all } : {}),
    });
    const { runs, reviews } = await service.runReview(
      workspaceId,
      req.params.id,
      targets,
      req.log,
    );
    return { pr_id: req.params.id, runs, reviews };
  });

  // ---- SSE: live run events (replay buffer first, then live; ends on done) -
  // No rate limit: SSE is one long-lived connection, not burst traffic.
  app.get(
    '/runs/:id/events',
    { schema: { params: IdParams }, config: { rateLimit: false } },
    async (req, reply) => {
    await getContext(container, req);
    const runId = req.params.id;

    reply.sse(
      (async function* () {
        // Bridge the in-memory RunBus to an async iterator the SSE plugin drains.
        const queue: RunEvent[] = [];
        let resolve: (() => void) | null = null;
        let done = false;

        const unsubscribe = container.runBus.subscribe(runId, (e) => {
          queue.push(e);
          resolve?.();
        });
        const offDone = container.runBus.onDone(runId, () => {
          done = true;
          resolve?.();
        });

        try {
          while (true) {
            if (queue.length === 0) {
              if (done) break;
              await new Promise<void>((r) => (resolve = r));
              resolve = null;
              continue;
            }
            const e = queue.shift()!;
            yield {
              id: String(e.seq),
              event: e.kind,
              data: JSON.stringify(e),
            };
          }
        } finally {
          unsubscribe();
          offDone();
        }
      })(),
    );
  });

  // ---- Active (in-flight) runs for a PR (server source of truth) ----------
  app.get('/pulls/:id/runs/active', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.activeRuns(workspaceId, req.params.id);
  });

  // ---- All runs for a PR (any status; the run history, incl. failures) -----
  app.get('/pulls/:id/runs', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.listRuns(workspaceId, req.params.id);
  });

  // ---- Delete one run from the history (+ its trace) ----------------------
  app.delete('/runs/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    const ok = await service.deleteRun(workspaceId, req.params.id);
    return { ok };
  });

  // ---- Cancel an in-flight run --------------------------------------------
  app.post('/runs/:id/cancel', { schema: { params: IdParams } }, async (req) => {
    await getContext(container, req);
    await service.cancelRun(req.params.id);
    return { ok: true };
  });

  // ---- Run trace (single document; A5 enriches with multi-agent/stats) ----
  app.get('/runs/:id/trace', { schema: { params: IdParams } }, async (req) => {
    await getContext(container, req);
    const trace = await service.getRunTrace(req.params.id);
    if (!trace) throw new NotFoundError('Run trace not found');
    return trace;
  });

  // ---- Reads --------------------------------------------------------------
  app.get('/pulls/:id/reviews', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.reviewsForPull(workspaceId, req.params.id);
  });

  // ---- Delete a whole review run (one agent's pass) + its findings --------
  app.delete('/reviews/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    const ok = await service.deleteReview(workspaceId, req.params.id);
    if (!ok) throw new NotFoundError('Review not found');
    return { ok: true };
  });

  // ---- Finding actions (accept / dismiss) ---------------------------------
  for (const action of FINDING_ACTIONS) {
    app.post(`/findings/:id/${action}`, { schema: { params: IdParams } }, async (req) => {
      const { workspaceId } = await getContext(container, req);
      const result = await service.actOnFinding(workspaceId, req.params.id, action);
      return result;
    });
  }

  // ---- GET /pulls/:id/intent (B9, REQ-7) ----------------------------------
  // Returns the latest extracted intent for a PR. 404 if none has been extracted.
  app.get(
    '/pulls/:id/intent',
    {
      schema: {
        params: IdParams,
        response: {
          200: PrIntentRecord,
          404: ApiErrorBody,
        },
      },
    },
    async (req) => {
      await getContext(container, req);
      const intent = await service.getIntent(req.params.id);
      if (!intent) throw new NotFoundError('No intent extracted for this PR yet');
      return { ...intent, pr_id: req.params.id };
    },
  );

  // ---- POST /pulls/:id/intent/recompute (B12, REQ-13) ---------------------
  // Force-runs extraction and replaces the stored pr_intent row.
  // Rate-limited tighter than default (10/min per workspace — cost-incurring call).
  app.post(
    '/pulls/:id/intent/recompute',
    {
      schema: {
        params: IdParams,
        response: {
          200: PrIntentRecord,
          404: ApiErrorBody,
          503: ApiErrorBody,
        },
      },
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const { workspaceId } = await getContext(container, req);

      // Verify the PR exists (workspace-scoped)
      const pull = await service.getPull(workspaceId, req.params.id);
      if (!pull) throw new NotFoundError('Pull request not found');

      // Resolve the cheap model (workspace override or registry default)
      const featureModel = await resolveFeatureModel(container, workspaceId, 'review_intent');

      // Build extractor input (strips patch bodies — REQ-11)
      const prFiles = await service.getPrFiles(pull.id);
      const commits = await service.getPrCommits(pull.id);
      const extractorInput = buildExtractorInput(pull, prFiles, commits, null);

      // Fire extraction — user-initiated so we surface errors (503) instead of swallowing
      const extractor = new IntentExtractor();
      // Minimal RunLogger that forwards structured events to Fastify's request log so
      // server operators can see prompt-assembly details and failure reasons
      // (recompute is not inside a run, so no SSE/trace sink is available).
      const reqLog = {
        info: (msg: string) => { req.log.info({ feature: 'intent-recompute' }, msg); },
        tool: (event: string, obj?: object) => {
          req.log.info({ feature: 'intent-recompute', event, ...obj }, `intent.tool:${event}`);
        },
        result: () => {},
        error: (msg: string) => { req.log.error({ feature: 'intent-recompute' }, msg); },
        event: () => {},
        step: async <T>(_: string, fn: () => Promise<T>) => fn(),
        logFor: () => [],
        forRun: function(this: typeof reqLog) { return this; },
      } as unknown as import('../../platform/run-logger.js').RunLogger;

      const extractResult = await extractor.extract(
        extractorInput,
        featureModel.model,
        featureModel.provider,
        container,
        reqLog,
        { cache: 'recompute' },
      );

      if (!extractResult.intent) {
        // Extraction failed — surface the actual reason (validation_errors from trace)
        const detail = extractResult.trace.validation_errors?.join('; ') ?? 'unknown';
        req.log.error(
          { feature: 'intent-recompute', model: featureModel.model, provider: featureModel.provider, detail },
          'intent recompute failed',
        );
        reply.status(503);
        return {
          error: {
            code: 'extraction_failed',
            message: `Intent extraction failed (${featureModel.provider}/${featureModel.model}): ${detail}`,
          },
        };
      }

      // Persist the new intent (upserts the row)
      await service.upsertIntent(pull.id, extractResult.intent, {
        model: featureModel.model,
        tokensIn: extractResult.trace.tokens_in,
        tokensOut: extractResult.trace.tokens_out,
        costUsd: extractResult.trace.cost_usd,
        extractedAt: new Date(),
      });

      return { ...extractResult.intent, pr_id: req.params.id };
    },
  );

  // ---- GET /pulls/:id/smart-diff (REQ-3) ----------------------------------
  // Returns the SmartDiff payload: files grouped by role, inline finding lines,
  // and a split suggestion (always too_big: false per plan non-goals).
  app.get(
    '/pulls/:id/smart-diff',
    {
      schema: {
        params: IdParams,
        response: {
          200: SmartDiffResponse,
          404: ApiErrorBody,
        },
      },
    },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      const pull = await service.getPull(workspaceId, req.params.id);
      if (!pull) throw new NotFoundError('Pull request not found');

      const [prFiles, reviews] = await Promise.all([
        service.getPrFiles(pull.id),
        service.reviewsForPull(workspaceId, pull.id),
      ]);

      // Project to minimal shapes — avoids leaking Drizzle row internals into the domain function
      const mappedFiles = prFiles.map((f) => ({
        path: f.path,
        additions: f.additions ?? 0,
        deletions: f.deletions ?? 0,
      }));
      const latestFindings = reviews.flatMap((r) => r.findings).map((f) => ({
        file: f.file,
        start_line: f.start_line,
      }));

      return buildSmartDiff(mappedFiles, latestFindings);
    },
  );
}
