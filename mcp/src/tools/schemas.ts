import { z } from 'zod';
import { FINDINGS_LIMIT_MAX } from '../constants.js';

/** Flat (primitive-only) input shapes of the tools. */
export const repoArg = z
  .string()
  .regex(/^[\w.-]+\/[\w.-]+$/, 'expected "owner/name"')
  .describe('GitHub repository as "owner/name", e.g. "acme/api"');
export const prArg = z.number().int().min(1).describe('Pull request number, e.g. 42');
export const agentArg = z.string().min(1).describe('Agent name or id from list_agents');
export const runIdArg = z.string().uuid().describe('run_id returned by run_agent_on_pr');
export const severityArg = z.enum(['CRITICAL', 'WARNING', 'SUGGESTION']).optional().describe('Minimum severity to include');
export const limitArg = z
  .number()
  .int()
  .min(1)
  .max(FINDINGS_LIMIT_MAX)
  .optional()
  .describe(`Max findings to return (1–${FINDINGS_LIMIT_MAX}, default 10)`);
export const responseFormatArg = z
  .enum(['concise', 'detailed'])
  .optional()
  .describe('concise (default) or detailed (adds rationale and suggestion)');

export const RunAgentInput = { repo: repoArg, pr: prArg, agent: agentArg };
export const GetFindingsInput = {
  run_id: runIdArg,
  severity: severityArg,
  limit: limitArg,
  response_format: responseFormatArg,
};
export const RepoInput = { repo: repoArg };
export const BlastRadiusInput = { repo: repoArg, pr: prArg };
