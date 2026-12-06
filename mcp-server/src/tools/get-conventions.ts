import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { DEFAULT_CONVENTIONS_LIMIT, MAX_LIMIT } from '../config.js';
import { fail, ok, READ_ONLY, repoField, type ToolDeps } from './shared.js';

export function registerGetConventions(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'get_conventions',
    {
      title: "Get a repo's DevDigest house conventions",
      description:
        "Get the house coding conventions accepted for a repository in DevDigest (the rules behind its repo-conventions review skill), each with the file:lines that prove it. Use when writing or reviewing code in that repo and you need its local rules. Returns accepted rules only unless include_pending is true.",
      inputSchema: {
        repo: repoField,
        include_pending: z
          .boolean()
          .optional()
          .describe('Also return pending (not yet reviewed) candidates'),
        limit: z.coerce
          .number()
          .int()
          .min(1)
          .max(MAX_LIMIT)
          .optional()
          .describe(`Max conventions to return (default ${DEFAULT_CONVENTIONS_LIMIT})`),
      },
      outputSchema: {
        repo: z.string(),
        scanned_at: z.string().nullable(),
        counts: z.object({ accepted: z.number(), pending: z.number(), rejected: z.number() }),
        conventions: z.array(
          z.object({
            rule: z.string(),
            category: z.string(),
            status: z.enum(['accepted', 'pending']),
            path: z.string(),
            start_line: z.number(),
            end_line: z.number(),
            confidence: z.number(),
          }),
        ),
        truncated: z.boolean(),
        next_step: z.string().nullable(),
      },
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const repo = await deps.resolver.repo(args.repo);
        const list = await deps.api.listConventions(repo.id);

        const counts = { accepted: 0, pending: 0, rejected: 0 };
        for (const c of list.items) counts[c.status] += 1;

        const wanted = list.items.filter(
          (c) => c.status === 'accepted' || (args.include_pending === true && c.status === 'pending'),
        );
        const limit = args.limit ?? DEFAULT_CONVENTIONS_LIMIT;
        const conventions = wanted.slice(0, limit).map((c) => ({
          rule: c.rule,
          category: c.category,
          status: c.status as 'accepted' | 'pending',
          path: c.evidence_path,
          start_line: c.start_line,
          end_line: c.end_line,
          confidence: c.confidence,
        }));
        const truncated = wanted.length > conventions.length;

        let nextStep: string | null = null;
        if (!list.scan) {
          nextStep =
            "No conventions scan yet: in DevDigest open the repo's Conventions page and run Scan.";
        } else if (counts.accepted === 0 && !args.include_pending) {
          nextStep = `${counts.pending} candidates are pending: accept them on the Conventions page, or call again with include_pending=true.`;
        } else if (truncated) {
          nextStep = 'Pass a larger limit to see more conventions.';
        }

        return ok({
          repo: repo.full_name,
          scanned_at: list.scan?.scanned_at ?? null,
          counts,
          conventions,
          truncated,
          next_step: nextStep,
        });
      } catch (err) {
        return fail(err);
      }
    },
  );
}
