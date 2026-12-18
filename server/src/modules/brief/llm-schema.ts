import { z } from 'zod';
import { IntentRiskKind } from '@devdigest/shared';

/** Strict model output (AC-16): every field required; the model supplies no path, line, URL or basis. */
export const BriefLlmOutput = z.object({
  summary: z.string(),
  risks: z.array(
    z.object({
      title: z.string(),
      severity: z.enum(['high', 'medium', 'low']),
      kind: IntentRiskKind,
      explanation: z.string(),
      evidence: z.array(z.string()),
    }),
  ),
  review_focus: z.array(
    z.object({
      anchor: z.string(),
      reason: z.string(),
      evidence: z.array(z.string()),
    }),
  ),
});
export type BriefLlmOutput = z.infer<typeof BriefLlmOutput>;

export const BRIEF_SCHEMA_NAME = 'pr_risk_brief';
