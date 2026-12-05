import { toToolResult } from '../errors';
import { resolveRepo } from '../resolve';
import { CategoryArg, GetConventionsOutput, RepoArg } from '../schemas';
import { ok } from './result';
import type { ToolDefinition, ToolDeps } from './types';

const input = { repo: RepoArg, category: CategoryArg };

export function getConventionsTool({ api }: ToolDeps): ToolDefinition<typeof input> {
  return {
    name: 'devdigest_get_conventions',
    config: {
      title: "Get a repo's accepted coding conventions",
      description:
        "Returns the coding conventions accepted for a repository in DevDigest (rule, category and the file that shows it). Use it to follow the repo's conventions when writing or reviewing code. No LLM call.",
      inputSchema: input,
      outputSchema: GetConventionsOutput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    handler: async ({ repo: repoArg, category }) => {
      try {
        const repo = await resolveRepo(api, repoArg);
        const list = await api.listConventions(repo.id);
        const wanted = category?.trim().toLowerCase();
        const conventions = list.candidates
          .filter((c) => c.status === 'accepted')
          .filter((c) => !wanted || c.category?.toLowerCase() === wanted)
          .map((c) => ({
            category: c.category,
            rule: c.rule,
            evidence_path: c.evidence_path,
            evidence_start_line: c.evidence_start_line,
          }));
        const out: GetConventionsOutput = { repo: repo.full_name, conventions, last_scan_at: list.last_scan_at };
        const summary =
          conventions.length === 0
            ? `No accepted conventions for ${repo.full_name}${wanted ? ` in category '${category}'` : ''}. Next: extract and accept them on the repo's Conventions page in DevDigest.`
            : `${conventions.length} accepted conventions for ${repo.full_name}.`;
        return ok(summary, out);
      } catch (err) {
        return toToolResult(err);
      }
    },
  };
}
