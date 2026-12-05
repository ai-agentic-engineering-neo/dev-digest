// Tool output schemas ("Tool contracts" in mcp/specs/M4-mcp.md). The SDK turns them into each tool's outputSchema
// and validates structuredContent against them. Nullable fields use `.nullable()`: Zod 4 emits
// `type: [T, "null"]` for plain primitives and `anyOf` for enums and constrained types (valid JSON Schema 2020-12).
import { z } from 'zod';
import { SEVERITIES } from '../api/schemas.js';

export const ResponseFormat = z.enum(['concise', 'detailed']);
export type ResponseFormat = z.infer<typeof ResponseFormat>;

export const SeverityOut = z.enum(SEVERITIES);

export const FindingOut = z.object({
  id: z.string(),
  severity: SeverityOut,
  category: z.enum(['bug', 'security', 'perf', 'style', 'test']),
  title: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  rationale: z.string().describe('≤300 chars concise, ≤1500 detailed'),
  suggestion: z.string().nullable().optional().describe('detailed only, ≤1000 chars'),
});
export type FindingOut = z.infer<typeof FindingOut>;

export const Truncated = z.object({
  shown: z.number().int(),
  total: z.number().int(),
  hint: z.string(),
});
export type Truncated = z.infer<typeof Truncated>;

export const SeverityCountsOut = z.object({
  CRITICAL: z.number().int(),
  WARNING: z.number().int(),
  SUGGESTION: z.number().int(),
});

export const RunOutcome = z.object({
  status: z.enum(['done', 'running', 'failed', 'cancelled']),
  run_id: z.string(),
  agent: z.string().describe('agent name'),
  attached: z.boolean().optional().describe('true = joined a run already in progress'),
  verdict: z.enum(['approve', 'comment', 'request_changes']).nullable(),
  score: z.number().int().min(0).max(100).nullable(),
  summary: z.string().nullable().describe('≤600 chars'),
  counts: SeverityCountsOut,
  findings: z.array(FindingOut),
  truncated: Truncated.optional(),
  duration_ms: z.number().int().nullable().optional(),
  cost_usd: z.number().nullable().optional(),
  next: z.string().optional().describe('the next tool call, when status is not done'),
});
export type RunOutcome = z.infer<typeof RunOutcome>;

export const ListAgentsOutput = z.object({
  agents: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      description: z.string().describe('≤160 chars'),
      provider: z.string(),
      model: z.string(),
      enabled: z.boolean(),
    }),
  ),
  total: z.number().int(),
  hint: z.string().optional(),
});
export type ListAgentsOutput = z.infer<typeof ListAgentsOutput>;

export const RunAgentOnPrOutput = RunOutcome.extend({
  repo: z.string(),
  pr: z.number().int(),
  data_notice: z.string(),
});
export type RunAgentOnPrOutput = z.infer<typeof RunAgentOnPrOutput>;

export const GetFindingsOutput = z.object({
  repo: z.string(),
  pr: z.number().int(),
  results: z.array(RunOutcome).describe('cost_usd omitted'),
  data_notice: z.string(),
  hint: z.string().optional(),
});
export type GetFindingsOutput = z.infer<typeof GetFindingsOutput>;

export const ConventionOut = z.object({
  rule: z.string(),
  category: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  evidence_path: z.string(),
  evidence_start_line: z.number().int().nullable(),
  evidence_snippet: z.string().optional().describe('detailed only, ≤400 chars'),
  evidence_url: z.string().nullable().optional().describe('detailed only'),
});
export type ConventionOut = z.infer<typeof ConventionOut>;

export const GetConventionsOutput = z.object({
  repo: z.string(),
  status: z.string(),
  scanned_at: z.string().nullable(),
  total: z.number().int(),
  conventions: z.array(ConventionOut),
  truncated: Truncated.optional(),
  data_notice: z.string(),
  hint: z.string().optional(),
});
export type GetConventionsOutput = z.infer<typeof GetConventionsOutput>;
