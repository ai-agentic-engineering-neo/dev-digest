import type { Db } from '../../src/db/client.js';
import * as t from '../../src/db/schema.js';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/platform/config.js';
import { MockGitClient, MockGitHubClient } from '../../src/adapters/mocks.js';
import type { LLMProvider } from '@devdigest/shared';

/** Shared setup of the eval integration tests (real Postgres, fake LLM). */

export const PATCH = '@@ -1,2 +10,3 @@\n keep\n+added one\n+added two';

export const CASE_DIFF = [
  'diff --git a/src/a.ts b/src/a.ts',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  PATCH,
  '',
].join('\n');

export function makeEvalApp(db: Db, llm?: LLMProvider) {
  const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
  return buildApp({
    config,
    db,
    overrides: {
      git: new MockGitClient(),
      github: new MockGitHubClient(),
      ...(llm ? { llm: { openrouter: llm } } : {}),
    },
  });
}

export type EvalApp = Awaited<ReturnType<typeof makeEvalApp>>;

export async function createAgent(app: EvalApp, name: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/agents',
    payload: { name, provider: 'openrouter', model: 'm-1', system_prompt: 'You review.' },
  });
  return res.json().id as string;
}

export const caseBody = (name: string, over: Record<string, unknown> = {}) => ({
  name,
  kind: 'must_find',
  input_diff: CASE_DIFF,
  input_meta: { title: 'PR', body: '' },
  expected_output: [{ file: 'src/a.ts', start_line: 11 }],
  ...over,
});

/** A PR with one stored file patch, a review by the agent, and one finding. */
export async function seedFinding(
  db: Db,
  workspaceId: string,
  agentId: string | null,
  triage: 'accepted' | 'dismissed' | 'none',
): Promise<string> {
  const suffix = Math.random().toString(36).slice(2, 8);
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'o', name: `r-${suffix}`, fullName: `o/r-${suffix}` })
    .returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number: 1,
      title: 'PR title',
      author: 'a',
      branch: 'b',
      base: 'main',
      headSha: 'abc',
      body: 'PR body',
    })
    .returning();
  await db.insert(t.prFiles).values({ prId: pr!.id, path: 'src/a.ts', additions: 2, deletions: 0, patch: PATCH });
  const [review] = await db
    .insert(t.reviews)
    .values({ workspaceId, prId: pr!.id, agentId, kind: 'review' })
    .returning();
  const [finding] = await db
    .insert(t.findings)
    .values({
      reviewId: review!.id,
      file: 'src/a.ts',
      startLine: 11,
      endLine: 11,
      severity: 'WARNING',
      category: 'bug',
      title: 'Found a bug',
      rationale: 'why',
      confidence: 0.9,
      acceptedAt: triage === 'accepted' ? new Date() : null,
      dismissedAt: triage === 'dismissed' ? new Date() : null,
    })
    .returning();
  return finding!.id;
}
