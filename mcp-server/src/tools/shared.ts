import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { DevDigestApi } from '../api.js';
import { toToolError } from '../errors.js';
import type { Resolver } from '../resolve.js';
import type { WaitOptions } from '../wait.js';

export interface ToolDeps {
  api: DevDigestApi;
  resolver: Resolver;
  /** Overridable in tests: polling interval and clock/sleep for waitForRun. */
  wait: Pick<WaitOptions, 'intervalMs' | 'sleep' | 'now'>;
}

export const repoField = z
  .string()
  .regex(/^[\w.-]+\/[\w.-]+$/)
  .describe('GitHub repository as owner/name, as imported into DevDigest, e.g. acme/payments-api');

export const prField = z.coerce
  .number()
  .int()
  .positive()
  .describe('Pull request number in that repository, e.g. 3');

export const agentField = z
  .string()
  .min(1)
  .describe('Agent name (case-insensitive, e.g. "Security Reviewer") or agent id from list_agents');

const severityField = z.enum(['CRITICAL', 'WARNING', 'SUGGESTION']);

export const runResultShape = {
  repo: z.string(),
  pr: z.number(),
  agent: z.string().nullable(),
  run_id: z.string().nullable(),
  status: z.enum(['done', 'running']),
  verdict: z
    .object({
      decision: z.enum(['approve', 'comment', 'request_changes']).nullable(),
      score: z.number().nullable().describe('0-100, higher is better'),
      blockers: z
        .number()
        .nullable()
        .describe("Findings at or above the agent's ci_fail_on gate"),
      summary: z.string().nullable(),
    })
    .nullable(),
  counts: z.object({ CRITICAL: z.number(), WARNING: z.number(), SUGGESTION: z.number() }),
  total_findings: z.number(),
  findings: z.array(
    z.object({
      severity: severityField,
      category: z.string(),
      title: z.string(),
      file: z.string(),
      start_line: z.number(),
      end_line: z.number(),
      rationale: z.string(),
      confidence: z.number(),
    }),
  ),
  truncated: z.boolean(),
  next_step: z.string().nullable(),
};

export const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

/** Success: structuredContent plus the same JSON as text for clients that ignore it. */
export function ok(structured: object): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(structured) }],
    structuredContent: structured as Record<string, unknown>,
  };
}

/** Failure: one text block, "what happened. what to do next." */
export function fail(err: unknown): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: toToolError(err).message }] };
}
