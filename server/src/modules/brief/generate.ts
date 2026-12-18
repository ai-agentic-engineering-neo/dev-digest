import { buildSmartDiff } from '@devdigest/reviewer-core';
import type { BriefErrorCode, PrRiskBrief, SmartDiffRole, StructuredResult } from '@devdigest/shared';
import { ConfigError, ExternalServiceError } from '../../platform/errors.js';
import { toJsonSchema } from '../../platform/structured.js';
import { TimeoutError, withTimeout } from '../../platform/resilience.js';
import {
  HANDLER_DEADLINE_MS,
  LLM_MAX_TOKENS,
  LLM_TIMEOUT_MS,
  MIN_LLM_WINDOW_MS,
  TERMINAL_WRITE_RESERVE_MS,
} from './constants.js';
import { assembleBrief, fitStorageLimit } from './domain/assemble.js';
import { fitToBudget } from './domain/budget.js';
import { buildDegradedContent } from './domain/degraded.js';
import { buildFacts } from './domain/facts.js';
import { groundOutput } from './domain/grounding.js';
import { computeBriefFingerprint, createDeadline } from './domain/lifecycle.js';
import { buildFingerprintInput } from './fingerprint.js';
import { BRIEF_SCHEMA_NAME, BriefLlmOutput } from './llm-schema.js';
import type {
  BlastReader,
  BriefStore,
  Clock,
  CostEstimator,
  DocPathLister,
  ModelResolver,
  RunLogger,
  Sha256,
  TokenCounter,
} from './ports.js';
import type { BriefFacts, BriefPrRow, Deadline, FinishInput, GroundedBrief } from './types.js';

/** What actually went wrong with the model call; logged, never shown. */
export type LlmFailureKind = 'truncated' | 'schema' | 'provider' | 'timeout' | 'config';

function structuredFailure(err: unknown): { finishReason: string | null } | null {
  if (err === null || typeof err !== 'object') return null;
  // OpenRouter path (reviewer-core `StructuredOutputError`): duck-typed, it carries `finishReason`.
  const e = err as { name?: unknown; finishReason?: unknown };
  if (e.name === 'StructuredOutputError') return { finishReason: typeof e.finishReason === 'string' ? e.finishReason : null };
  // OpenAI / Anthropic adapters: `ExternalServiceError` whose details carry the raw output.
  if (err instanceof ExternalServiceError) {
    const d = err.details;
    if (d !== null && typeof d === 'object' && 'raw' in d) {
      const fr = (d as { finishReason?: unknown }).finishReason;
      return { finishReason: typeof fr === 'string' ? fr : null };
    }
  }
  return null;
}

export function describeLlmFailure(err: unknown): LlmFailureKind {
  if (err instanceof ConfigError) return 'config';
  if (err instanceof TimeoutError) return 'timeout';
  const sf = structuredFailure(err);
  if (sf) return sf.finishReason === 'length' ? 'truncated' : 'schema';
  return 'provider';
}

/** Maps a provider/timeout/config error to an error code (AC-31). Truncation is a schema failure (EC-39). */
export function classifyLlmError(
  err: unknown,
): 'llm_schema' | 'llm_timeout' | 'llm_error' | 'no_llm_key' {
  switch (describeLlmFailure(err)) {
    case 'config':
      return 'no_llm_key';
    case 'timeout':
      return 'llm_timeout';
    case 'truncated':
    case 'schema':
      return 'llm_schema';
    default:
      return 'llm_error';
  }
}

export interface BriefRunnerDeps {
  store: BriefStore;
  blast: BlastReader;
  docs: DocPathLister;
  model: ModelResolver;
  tokens: TokenCounter;
  cost: CostEstimator;
  log: RunLogger;
  clock: Clock;
  sha256: Sha256;
}

const BRIEF_TEMPERATURE = 0.2;

type Failure = Extract<BriefErrorCode, 'llm_schema' | 'llm_timeout' | 'llm_error' | 'no_llm_key' | 'input_too_large'>;

interface Attempt {
  prId: string;
  generationId: string;
  startedMs: number;
  deadline: Deadline;
}

/**
 * Runs one brief generation end to end (AC-1, AC-13, AC-30, AC-31, AC-32, AC-33).
 * `run` never throws: any failure becomes a `failed` row with a fixed code, and one attempt
 * makes at most one provider request (no retry anywhere).
 */
export class BriefGenerationRunner {
  constructor(private readonly d: BriefRunnerDeps) {}

  async run(payload: { prId: string; generationId: string }): Promise<void> {
    // The one deadline of the attempt (D6): every phase below derives its budget from it.
    const deadline = createDeadline(this.d.clock.now(), HANDLER_DEADLINE_MS);
    const at: Attempt = { ...payload, startedMs: this.d.clock.now(), deadline };
    try {
      await this.execute(at);
    } catch {
      // Only a fixed code is stored or logged: never the message, the stack or PR text.
      await this.finish(at, failedAttemptOnly('internal', null, null));
    }
  }

  private async execute(at: Attempt): Promise<void> {
    const d = this.d;
    const { prId, generationId, deadline } = at;
    if (!(await d.store.markRunning(prId, generationId))) return; // superseded or lease expired (AC-30)

    // AC-33: the snapshot SHAs the whole attempt is committed against.
    const pr = await d.store.getPrForJob(prId);
    if (!pr) {
      await this.finish(at, failedAttemptOnly('pr_not_found', null, null));
      return;
    }

    // ---- facts (bounded; timeout -> internal, no degraded brief) ----
    const collected = await this.phase(deadline, () => this.collect(pr));
    const { facts, sources, filesWithoutPatch, droppedPaths, redactionsInput, statuses, indexSha, intent } = collected;

    // ---- model, fingerprint, budget ----
    const picked = await this.phase(deadline, async () => {
      const choice = await d.model.choose(pr.workspaceId);
      try {
        return { choice, resolved: await d.model.resolve(choice), failure: null as Failure | null };
      } catch (err) {
        return { choice, resolved: null, failure: classifyLlmError(err) as Failure };
      }
    });
    const { choice, resolved } = picked;
    let failure: Failure | null = picked.failure;
    const provider = resolved?.provider ?? choice.provider;
    const model = resolved?.model ?? choice.model;

    const fingerprint = computeBriefFingerprint(
      buildFingerprintInput({ pr, intent, blastIndexSha: indexSha, findingStatuses: statuses, choice }),
      d.sha256,
    );

    const built = fitToBudget({
      facts,
      schemaJson: JSON.stringify(toJsonSchema(BriefLlmOutput, BRIEF_SCHEMA_NAME)),
      count: (text) => d.tokens.count(text),
    });
    if (!built.ok && failure === null) failure = 'input_too_large';

    // ---- AC-30 / AC-33: ownership and revision, before any request or write ----
    const own = await d.store.checkOwnership(prId, generationId);
    if (!own.owned) {
      d.log.info({ prId, generationId, outcome: 'not_owned' }, 'brief generation superseded');
      return;
    }
    if (own.headSha !== pr.headSha || own.filesHeadSha !== pr.filesHeadSha) {
      await this.finish(at, failedAttemptOnly('revision_changed', provider, model));
      return;
    }

    // ---- the one provider request ----
    let result: StructuredResult<BriefLlmOutput> | null = null;
    if (failure === null && built.ok && resolved) {
      const window = Math.min(LLM_TIMEOUT_MS, deadline.remainingMs(d.clock.now()) - TERMINAL_WRITE_RESERVE_MS);
      if (window < MIN_LLM_WINDOW_MS) {
        failure = 'llm_timeout';
      } else {
        try {
          const call = (async () =>
            resolved.llm.completeStructured({
              model: resolved.model,
              schema: BriefLlmOutput,
              schemaName: BRIEF_SCHEMA_NAME,
              messages: built.messages,
              temperature: BRIEF_TEMPERATURE,
              maxTokens: LLM_MAX_TOKENS,
              timeoutMs: window,
              maxRetries: 0,
              transportRetries: 0,
            }))();
          call.catch(() => undefined); // a late rejection after the race must not crash the process
          result = await withTimeout(call, window);
        } catch (err) {
          failure = err instanceof TimeoutError ? 'llm_timeout' : (classifyLlmError(err) as Failure);
          // Sanitized diagnostics: failure kind, error class, HTTP status, redacted + truncated message (never the key or raw output).
          const e = err as { name?: string; status?: number; message?: string };
          d.log.warn(
            {
              prId,
              failureKind: describeLlmFailure(err),
              errName: e?.name ?? 'unknown',
              errStatus: typeof e?.status === 'number' ? e.status : null,
              errMessage: String(e?.message ?? '').replace(/(sk-|Bearer\s+)[\w.-]+/gi, '[redacted]').slice(0, 400),
            },
            'brief llm call failed',
          );
        }
      }
    }

    // ---- ground + assemble (pure, never skipped by the deadline) ----
    const revisionProven = pr.filesHeadSha !== null && pr.filesHeadSha === pr.headSha;
    const estimated = built.estimated;
    const shed = built.shed;
    const tokensIn = result ? result.tokensIn : null;
    const tokensOut = result ? result.tokensOut : null;
    const costUsd = result && tokensIn !== null && tokensOut !== null ? d.cost.estimate(resolved!.model, tokensIn, tokensOut) : null;

    const assemble = (grounded: GroundedBrief | null, error: BriefErrorCode | null, forFacts: BriefFacts): PrRiskBrief =>
      assembleBrief({
        facts: forFacts,
        sources,
        grounded,
        error,
        meta: {
          headSha: pr.headSha,
          filesHeadSha: pr.filesHeadSha,
          generatedAt: new Date().toISOString(),
          provider,
          model,
          tokensIn,
          tokensOut,
          costUsd,
        },
        coverage: {
          input_tokens_estimated: estimated,
          shed,
          dropped: { risks: 0, focus: 0, text: 0, paths: droppedPaths },
          adjusted: { severity: 0 },
          files_without_patch: filesWithoutPatch,
          redactions: { input: redactionsInput, output: {} },
        },
      });
    const degraded = (error: BriefErrorCode): PrRiskBrief => {
      const content = buildDegradedContent(facts, { facts, headSha: pr.headSha, linesProven: revisionProven });
      return assemble(
        {
          summary: null,
          risks: content.risks,
          review_focus: content.review_focus,
          dropped: { risks: 0, focus: 0, text: 0, paths: 0 },
          adjusted: { severity: 0 },
          redactionsOutput: content.redactionsOutput,
        },
        error,
        facts,
      );
    };

    let error: BriefErrorCode | null = failure;
    let fitted = null as ReturnType<typeof fitStorageLimit>;
    if (failure === null && result && built.ok) {
      const grounded = groundOutput(result.data, { facts: built.facts, headSha: pr.headSha, linesProven: revisionProven });
      fitted = fitStorageLimit(assemble(grounded, null, built.facts));
      if (!fitted) error = 'brief_too_large';
    }
    if (error !== null) {
      fitted = fitStorageLimit(degraded(error));
      if (!fitted) error = 'brief_too_large'; // D16: attempt group only
    }

    // ---- terminal CAS (always attempted; AC-33: committed with the snapshot SHA) ----
    const headNow = await d.store.readHeadSha(prId).catch(() => null);
    const finishInput: FinishInput = {
      status: error === null ? 'succeeded' : 'failed',
      error,
      provider,
      model,
      tokensIn,
      tokensOut,
      brief: fitted ? fitted.brief : null,
      briefHeadSha: fitted ? pr.headSha : null,
      generatedAt: fitted ? fitted.brief.generated_at : null,
      costUsd,
      inputFingerprint: fitted ? fingerprint : null,
    };
    await this.finish(at, finishInput, { headMoved: headNow !== null && headNow !== pr.headSha });
  }

  /** Reads every fact input and builds the fact object (AC-1: DB only, no GitHub). */
  private async collect(pr: BriefPrRow) {
    const d = this.d;
    const [files, intent, blast, found, docPaths] = await Promise.all([
      d.store.getPrFiles(pr.id),
      d.store.getStoredIntent(pr.id),
      d.blast.read(pr.workspaceId, pr.repoId, pr.number),
      d.store.getFindingsForHead(pr.workspaceId, pr.id, pr.filesHeadSha),
      d.docs.list(pr.workspaceId, pr.repoId).catch(() => null),
    ]);
    const smart = buildSmartDiff(files.map((f) => ({ path: f.path, additions: f.additions, deletions: f.deletions })), {
      headSha: pr.filesHeadSha,
    });
    const roles = new Map<string, SmartDiffRole>();
    for (const g of smart.groups) for (const f of g.files) roles.set(f.path, g.role);
    const built = buildFacts({
      pr,
      files,
      roles,
      tooBig: smart.split_suggestion.too_big,
      intent,
      blast,
      findings: found.open,
      reviewForHead: found.reviewForHead,
      docPaths,
    });
    return { ...built, intent, statuses: found.statuses, indexSha: blast.index_sha ?? null };
  }

  /**
   * Runs a pre-request phase under what is left of the deadline minus the terminal-write reserve
   * and the minimum LLM window. Timeout (or no budget at all) -> `TimeoutError` -> `internal`.
   */
  private async phase<T>(deadline: Deadline, fn: () => Promise<T>): Promise<T> {
    const allowance = deadline.remainingMs(this.d.clock.now()) - TERMINAL_WRITE_RESERVE_MS - MIN_LLM_WINDOW_MS;
    if (allowance <= 0) throw new TimeoutError(0);
    const p = fn();
    p.catch(() => undefined);
    return withTimeout(p, allowance);
  }

  /** Terminal write: never throws; 0 rows (superseded / lease expired) stops silently. */
  private async finish(at: Attempt, input: FinishInput, extra: Record<string, boolean> = {}): Promise<void> {
    const d = this.d;
    let written = false;
    try {
      written = await d.store.finish(at.prId, at.generationId, input);
    } catch {
      written = false;
    }
    // AC-43: ids, status, durations, counts, USD and fixed codes only.
    d.log.info(
      {
        prId: at.prId,
        generationId: at.generationId,
        status: input.status,
        error: input.error,
        written,
        stored: input.brief !== null,
        tokensIn: input.tokensIn,
        tokensOut: input.tokensOut,
        costUsd: input.costUsd,
        durationMs: d.clock.now() - at.startedMs,
        ...extra,
      },
      'brief generation finished',
    );
  }
}

/** Attempt-group-only terminal write (no brief group). */
function failedAttemptOnly(error: BriefErrorCode, provider: string | null, model: string | null): FinishInput {
  return {
    status: 'failed',
    error,
    provider,
    model,
    tokensIn: null,
    tokensOut: null,
    brief: null,
    briefHeadSha: null,
    generatedAt: null,
    costUsd: null,
    inputFingerprint: null,
  };
}
