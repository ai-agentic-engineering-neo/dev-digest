import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RepoConventions } from '@devdigest/shared';
import { SKILLS_TOTAL_MAX, SKILL_BODY_MAX } from '../constants.js';
import type { SkillListItem } from '../api/client.js';
import { clip, wrapData } from '../domain/format.js';
import { findRepo } from '../domain/resolve.js';
import { mapApiError } from './errors.js';
import { RepoInput } from './schemas.js';
import type { ToolDeps } from './deps.js';

function filesSection(slug: string, conv: RepoConventions): string {
  const lines = [`## Convention files from ${slug} clone (source: repository)`];
  if (!conv.clone_available) {
    lines.push('Clone not available; DevDigest has not cloned this repo yet (Repos → Refresh).');
  } else if (conv.files.length === 0) {
    lines.push('No convention files found in the clone.');
  }
  for (const f of conv.files) {
    lines.push(`### ${f.path} (${f.source})`, wrapData('convention-file', f.path, f.content));
    if (f.truncated) lines.push('[truncated]');
  }
  if (conv.omitted_files.length > 0) {
    lines.push(`Omitted (over the size budget): ${conv.omitted_files.join(', ')}`);
  }
  return lines.join('\n');
}

function samplesSection(conv: RepoConventions): string {
  const { index } = conv;
  const lines = [`## Representative files (source: repo-intel index, status ${index.status})`];
  if (conv.samples.length > 0) lines.push(...conv.samples.map((p) => `- ${p}`));
  else lines.push('No representative files indexed.');
  if (index.status !== 'full') {
    lines.push(
      `Index is ${index.status} (${index.reason ?? 'no reason given'}); press Resync on the repo in DevDigest for better samples.`,
    );
  }
  return lines.join('\n');
}

/** DevDigest skills are trusted workspace rules: shown unwrapped, in their own section. */
function skillsSection(skills: SkillListItem[]): string {
  const lines = ['## DevDigest review rules (source: DevDigest skills, enabled in this workspace)'];
  const enabled = skills.filter((s) => s.enabled);
  if (enabled.length === 0) lines.push('No enabled skills.');
  let used = 0;
  let omitted = 0;
  for (const s of enabled) {
    const body = clip(s.body.trim(), SKILL_BODY_MAX);
    if (used + body.length > SKILLS_TOTAL_MAX) {
      omitted += 1;
      continue;
    }
    used += body.length;
    lines.push(`- ${s.name} [${s.type}] — ${s.description}`, body);
  }
  if (omitted > 0) lines.push(`${omitted} more skills omitted (size budget).`);
  return lines.join('\n');
}

export function registerGetConventions(server: McpServer, deps: ToolDeps): void {
  const { api, apiUrl, results } = deps;
  server.registerTool(
    'get_conventions',
    {
      description:
        'Get the coding conventions DevDigest knows for a repository: convention files from its clone (CLAUDE.md, AGENTS.md, skills, CONTRIBUTING, linter configs), representative files from the repo-intel index, and the enabled DevDigest review rules. Use it before writing code you will submit for review.',
      inputSchema: RepoInput,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args, extra) => {
      try {
        const repos = await api.listRepos(extra.signal);
        const repo = findRepo(repos, args.repo);
        if (!repo) {
          return results.toolError(
            `Repository ${args.repo} is not connected to DevDigest.`,
            'Add it in the DevDigest UI (Repos → Add repository), wait for the clone, then retry.',
          );
        }
        const [conv, skills] = await Promise.allSettled([
          api.getConventions(repo.id, extra.signal),
          api.listSkills(extra.signal),
        ]);
        if (conv.status === 'rejected' && skills.status === 'rejected') {
          return mapApiError(conv.reason, { apiUrl, results });
        }
        const unavailable = (what: string, reason: unknown) =>
          `## ${what}\nunavailable: ${reason instanceof Error ? reason.message : 'error'}`;
        const sections =
          conv.status === 'fulfilled'
            ? [filesSection(args.repo, conv.value), samplesSection(conv.value)]
            : [
                unavailable(`Convention files from ${args.repo} clone (source: repository)`, conv.reason),
                unavailable('Representative files (source: repo-intel index)', conv.reason),
              ];
        sections.push(
          skills.status === 'fulfilled'
            ? skillsSection(skills.value)
            : unavailable('DevDigest review rules (source: DevDigest skills)', skills.reason),
        );
        return results.toolText(sections.join('\n\n'));
      } catch (err) {
        return mapApiError(err, { apiUrl, results });
      }
    },
  );
}
