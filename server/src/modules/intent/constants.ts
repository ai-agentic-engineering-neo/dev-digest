import { INTENT_PROMPT_LIMITS } from '@devdigest/reviewer-core';

/**
 * Fetch budgets for the intent classifier's sources. The prompt builder
 * (reviewer-core) clips to the same limits; fetching within them keeps
 * requests small.
 */
export const LIMITS = INTENT_PROMPT_LIMITS;

/** One source fetch (PR detail, issue, doc) may take this long. */
export const FETCH_TIMEOUT_MS = 10_000;
/** All source fetches of one derivation together. */
export const TOTAL_FETCH_BUDGET_MS = 20_000;

/** Unavailable sources listed (and shown) per derivation, at most. */
export const MAX_UNAVAILABLE_SOURCES = 10;

/** Caps applied by code to the classifier's answer (the JSON schema stays types only). */
export const SUMMARY_MAX_CHARS = 600;
export const SCOPE_MAX_ITEMS = 10;
export const MISSING_CONTEXT_MAX_ITEMS = 10;
export const ITEM_MAX_CHARS = 200;

/** Structured-output schema name (also the MockLLMProvider fixture key). */
export const CLASSIFICATION_SCHEMA_NAME = 'IntentClassification';
