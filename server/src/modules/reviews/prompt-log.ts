/**
 * Safe structured logging of prompt assembly.
 *
 * PRIVACY CONTRACT: the log objects below are built field-by-field from an
 * explicit allowlist — numbers, plus strings that are members of closed unions
 * (section names/sources/status/reason) or ids we generate (runId, model id
 * chosen by the agent config). Nothing derived from prompt/diff/spec/skill
 * text, and no whole objects/errors, ever reach the logger.
 *
 * Token counts are ESTIMATES (chars/4), always labelled as such — not API usage.
 */
import type { PromptBuiltEvent, PromptSectionMeta } from '@devdigest/reviewer-core';

/** Minimal pino-compatible logger. */
export type PromptLogger = {
  info: (obj: Record<string, unknown>, msg?: string) => void;
  debug: (obj: Record<string, unknown>, msg?: string) => void;
};

export const TOKENS_ESTIMATE_METHOD = 'chars/4';

/** Single place where tokens are estimated for logging. */
export function estimateTokens(chars: number): number {
  return Math.ceil(chars / 4);
}

const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/;
const UUID_LIKE = /^[A-Za-z0-9-]{1,64}$/;

/** Model ids are config-controlled, but never log anything id-shaped-wrong. */
function safeModel(model: string): string {
  return MODEL_ID.test(model) ? model : 'invalid_model_id';
}
function safeId(id: string): string {
  return UUID_LIKE.test(id) ? id : 'invalid_id';
}

export function correlationId(runId: string, e: Pick<PromptBuiltEvent, 'phase' | 'chunkIndex'>): string {
  return `${safeId(runId)}:${e.phase}:${e.chunkIndex}`;
}

function sectionEntry(s: PromptSectionMeta) {
  return {
    name: s.name,
    source: s.source,
    order: s.order,
    chars: s.chars,
    tokensEstimated: estimateTokens(s.chars),
    status: s.status,
    ...(s.reason ? { reason: s.reason } : {}),
  };
}

export function buildStandardEntry(runId: string, e: PromptBuiltEvent) {
  const m = e.meta;
  return {
    event: 'prompt.assembled',
    correlationId: correlationId(runId, e),
    model: safeModel(e.model),
    promptChars: m.promptChars,
    systemChars: m.systemChars,
    userChars: m.userChars,
    sectionCount: m.sections.filter((s) => s.status !== 'skipped').length,
    tokensEstimated: estimateTokens(m.promptChars),
    tokensEstimateMethod: TOKENS_ESTIMATE_METHOD,
    durationMs: e.durationMs,
  };
}

export function buildVerboseEntry(runId: string, e: PromptBuiltEvent) {
  return {
    event: 'prompt.sections',
    correlationId: correlationId(runId, e),
    separatorChars: e.meta.separatorChars,
    sections: e.meta.sections.map(sectionEntry),
  };
}

/**
 * Returns the `onPromptBuilt` callback for one run. Logging failures are
 * reported with a FIXED message only (no error text/stack) and never thrown.
 */
export function makePromptLogHook(
  logger: PromptLogger | undefined,
  runId: string,
  verbose: boolean,
): (e: PromptBuiltEvent) => void {
  return (e) => {
    if (!logger) return;
    try {
      logger.info(buildStandardEntry(runId, e), 'prompt assembled');
      if (verbose) logger.debug(buildVerboseEntry(runId, e), 'prompt sections');
    } catch {
      try {
        logger.info({ event: 'prompt.log_failed' }, 'prompt logging failed');
      } catch {
        /* swallow: logging must never affect a review */
      }
    }
  };
}
