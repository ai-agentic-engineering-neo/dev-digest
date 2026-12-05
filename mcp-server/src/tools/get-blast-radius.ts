import { ToolError, toolErrorResult } from '../errors';
import { BlastRadiusOutput, PrArg, RepoArg } from '../schemas';
import type { ToolDefinition, ToolDeps } from './types';

const input = { repo: RepoArg, pr: PrArg };

/** Honest stub: the output schema is final, the body is homework. */
export function getBlastRadiusTool(_deps: ToolDeps): ToolDefinition<typeof input> {
  return {
    name: 'devdigest_get_blast_radius',
    config: {
      title: "Get a PR's blast radius (not implemented yet)",
      description:
        "(Not implemented yet) Which files and symbols a PR's changes can affect. Always returns an error for now; use devdigest_get_findings for the review result.",
      inputSchema: input,
      outputSchema: BlastRadiusOutput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    handler: async () =>
      toolErrorResult(
        new ToolError(
          'devdigest_get_blast_radius is not implemented yet (planned in homework).',
          'Use devdigest_get_findings for the review result.',
        ),
      ),
  };
}
