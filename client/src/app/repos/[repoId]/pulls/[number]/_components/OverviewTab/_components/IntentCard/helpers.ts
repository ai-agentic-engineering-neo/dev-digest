import type { IntentConfidence, IntentSourceStatus } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { CONFIDENCE_TONE, SHORT_SHA_LENGTH, SOURCE_STATUS_TONE, type Tone } from "./constants";

/** Abbreviated commit SHA; empty string when unknown (intents stored before M3 have no head SHA). */
export function shortSha(sha: string | null | undefined): string {
  return sha ? sha.slice(0, SHORT_SHA_LENGTH) : "";
}

export function confidenceTone(confidence: IntentConfidence): Tone {
  return CONFIDENCE_TONE[confidence];
}

export function sourceStatusTone(status: IntentSourceStatus): Tone {
  return SOURCE_STATUS_TONE[status];
}

/**
 * Message to show when deriving failed: the API error envelope's message (already
 * sanitized by the server, e.g. "OPENROUTER_API_KEY is not configured"), or null for
 * anything else so the caller falls back to a generic text.
 */
export function deriveErrorMessage(error: unknown): string | null {
  return error instanceof ApiError && error.message ? error.message : null;
}
