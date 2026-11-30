import { z } from 'zod';
import { Intent } from './brief.js';

/**
 * Intent Layer (M3) contracts: LLM classification output, provenance sources,
 * trace info and the allowlist host pattern.
 */

export const IntentRiskKind = z.enum([
  'security',
  'auth',
  'data',
  'dependency',
  'performance',
  'api',
  'config',
  'other',
]);
export type IntentRiskKind = z.infer<typeof IntentRiskKind>;

export const IntentRiskArea = z.object({
  label: z.string(),
  kind: IntentRiskKind,
});
export type IntentRiskArea = z.infer<typeof IntentRiskArea>;

export const IntentEvidenceLevel = z.enum(['high', 'medium', 'low']);
export type IntentEvidenceLevel = z.infer<typeof IntentEvidenceLevel>;

export const IntentSourceKind = z.enum([
  'title',
  'description',
  'branch',
  'commits',
  'files',
  'issue',
  'repo_doc',
  'url',
]);
export type IntentSourceKind = z.infer<typeof IntentSourceKind>;

export const IntentSourceStatus = z.enum(['used', 'failed', 'skipped']);
export type IntentSourceStatus = z.infer<typeof IntentSourceStatus>;

export const IntentSource = z.object({
  kind: IntentSourceKind,
  ref: z.string(),
  title: z.string().nullable(),
  status: IntentSourceStatus,
  reason: z.string().nullable(),
  direct: z.boolean(),
});
export type IntentSource = z.infer<typeof IntentSource>;

/**
 * LLM output. Every field is required and carries no .optional/.min/.max so it
 * stays valid under strict json_schema structured output.
 */
export const IntentClassification = Intent.extend({
  risk_areas: z.array(IntentRiskArea),
  confidence: z.number(),
});
export type IntentClassification = z.infer<typeof IntentClassification>;

export const IntentTraceInfo = z.object({
  cached: z.boolean(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  evidence_level: IntentEvidenceLevel,
  confidence: z.number().nullable(),
  cost_usd: z.number().nullable(),
  tokens_in: z.number().int().nullable(),
  tokens_out: z.number().int().nullable(),
  sources: z.array(IntentSource),
});
export type IntentTraceInfo = z.infer<typeof IntentTraceInfo>;

/** Hostname or `*.`-wildcard hostname allowed for intent URL fetching. */
export const IntentHostPattern = z
  .string()
  .max(253)
  .regex(/^(\*\.)?([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/);
export type IntentHostPattern = z.infer<typeof IntentHostPattern>;
