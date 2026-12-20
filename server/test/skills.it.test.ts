import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ChatMessage, Review } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockEmbedder, MockGitClient, MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const describeIfDocker = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[skills] Docker not available — skipping integration tests.');
}

/**
 * Skills against a real Postgres: CRUD + version history, the agent/skill
 * counts, workspace scoping, the agent's Skills tab (PUT /agents/:id/skills),
 * the import preview route, and which skills a review run puts in the prompt.
 */

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  retries: 3,
   redisUrl: x,`;

const EMPTY_REVIEW: Review = {
  verdict: 'approve',
  summary: 'Looks fine.',
  score: 90,
  findings: [],
};

const skillBody = (name: string) => {
  return {
    name,
    description: `Use when reviewing tests. Check ${name}.`,
    type: 'rubric' as const,
    body: `Body of ${name}.`,
  };
};

describeIfDocker('skills (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let llm: MockLLMProvider;
  let app: FastifyInstance;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [workspace] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = workspace!.id;

    llm = new MockLLMProvider('openai', { structured: EMPTY_REVIEW });
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        github: new MockGitHubClient(),
        llm: { openai: llm },
      },
    });
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  async function createSkill(name: string, extra: Record<string, unknown> = {}): Promise<string> {
    const response = await app.inject({ method: 'POST', url: '/skills', payload: { ...skillBody(name), ...extra } });
    expect(response.statusCode).toBe(201);

    return response.json().id as string;
  }

  async function createAgent(name: string): Promise<string> {
    const response = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name, provider: 'openai', model: 'gpt-4.1', system_prompt: 'Review tests.' },
    });
    expect(response.statusCode).toBe(201);

    return response.json().id as string;
  }

  async function insertForeignSkill(): Promise<string> {
    const [otherWorkspace] = await pg.handle.db.insert(t.workspaces).values({ name: `other-${Date.now()}` }).returning();
    const [foreign] = await pg.handle.db
      .insert(t.skills)
      .values({
        workspaceId: otherWorkspace!.id,
        name: 'foreign',
        description: 'd',
        type: 'custom',
        source: 'manual',
        body: 'b',
      })
      .returning();

    return foreign!.id;
  }

  it('creates, reads, updates and deletes a skill; only a body change bumps the version', async () => {
    const skillId = await createSkill('uncovered-branches');

    const fetched = (await app.inject({ method: 'GET', url: `/skills/${skillId}` })).json();
    expect(fetched).toMatchObject({ name: 'uncovered-branches', source: 'manual', enabled: true, version: 1 });

    const renamed = await app.inject({
      method: 'PUT',
      url: `/skills/${skillId}`,
      payload: { name: 'branches', description: 'Use when…', type: 'convention', enabled: false },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json()).toMatchObject({ name: 'branches', type: 'convention', enabled: false, version: 1 });

    const sameBody = await app.inject({ method: 'PUT', url: `/skills/${skillId}`, payload: { body: 'Body of uncovered-branches.' } });
    expect(sameBody.json().version).toBe(1);

    const newBody = await app.inject({ method: 'PUT', url: `/skills/${skillId}`, payload: { body: 'Second body.' } });
    expect(newBody.json()).toMatchObject({ body: 'Second body.', version: 2 });

    await app.inject({ method: 'PUT', url: `/skills/${skillId}`, payload: { body: 'Third body.' } });

    const versions = await pg.handle.db
      .select()
      .from(t.skillVersions)
      .where(eq(t.skillVersions.skillId, skillId))
      .orderBy(asc(t.skillVersions.version));
    expect(
      versions.map((version) => {
        return [version.version, version.body];
      }),
    ).toEqual([
      [1, 'Body of uncovered-branches.'],
      [2, 'Second body.'],
    ]);

    const deleted = await app.inject({ method: 'DELETE', url: `/skills/${skillId}` });
    expect(deleted.json()).toEqual({ ok: true });
    expect((await app.inject({ method: 'GET', url: `/skills/${skillId}` })).statusCode).toBe(404);
  });

  it('rejects an invalid create body with 422 and defaults an imported skill to disabled', async () => {
    const invalid = await app.inject({ method: 'POST', url: '/skills', payload: { ...skillBody('x'), description: '' } });
    expect(invalid.statusCode).toBe(422);

    const importedId = await createSkill('imported-one', { source: 'imported_file' });
    const imported = (await app.inject({ method: 'GET', url: `/skills/${importedId}` })).json();
    expect(imported).toMatchObject({ source: 'imported_file', enabled: false });
  });

  it('keeps another workspace’s skills out of reach', async () => {
    const foreignId = await insertForeignSkill();

    expect((await app.inject({ method: 'GET', url: `/skills/${foreignId}` })).statusCode).toBe(404);
    expect(
      (await app.inject({ method: 'PUT', url: `/skills/${foreignId}`, payload: { name: 'mine' } })).statusCode,
    ).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/skills/${foreignId}` })).statusCode).toBe(404);

    const listed = (await app.inject({ method: 'GET', url: '/skills' })).json() as { id: string }[];
    expect(
      listed.some((skill) => {
        return skill.id === foreignId;
      }),
    ).toBe(false);

    const agentId = await createAgent('Scoping agent');
    const viaPut = await app.inject({
      method: 'PUT',
      url: `/agents/${agentId}/skills`,
      payload: { skills: [{ skill_id: foreignId, enabled: true }] },
    });
    expect(viaPut.statusCode).toBe(400);
    expect(viaPut.json().error.details.unknown_skill_ids).toEqual([foreignId]);

    const viaLegacyPost = await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/skills`,
      payload: { skill_id: foreignId },
    });
    expect(viaLegacyPost.statusCode).toBe(400);
  });

  it('PUT /agents/:id/skills saves order and enabled, refuses duplicates, and feeds both counts', async () => {
    const agentId = await createAgent('Counting agent');
    const otherAgentId = await createAgent('Other counting agent');
    const firstId = await createSkill('count-first');
    const secondId = await createSkill('count-second');

    const saved = await app.inject({
      method: 'PUT',
      url: `/agents/${agentId}/skills`,
      payload: {
        skills: [
          { skill_id: secondId, enabled: false },
          { skill_id: firstId, enabled: true },
        ],
      },
    });
    expect(saved.statusCode).toBe(200);
    expect(
      saved.json().map((agentSkill: { order: number; enabled: boolean; skill: { id: string } }) => {
        return [agentSkill.order, agentSkill.enabled, agentSkill.skill.id];
      }),
    ).toEqual([
      [0, false, secondId],
      [1, true, firstId],
    ]);

    const listed = (await app.inject({ method: 'GET', url: `/agents/${agentId}/skills` })).json();
    expect(listed[0].skill.name).toBe('count-second');

    await app.inject({
      method: 'PUT',
      url: `/agents/${otherAgentId}/skills`,
      payload: { skills: [{ skill_id: firstId, enabled: true }] },
    });

    const duplicate = await app.inject({
      method: 'PUT',
      url: `/agents/${agentId}/skills`,
      payload: {
        skills: [
          { skill_id: firstId, enabled: true },
          { skill_id: firstId, enabled: false },
        ],
      },
    });
    expect(duplicate.statusCode).toBe(400);

    const skills = (await app.inject({ method: 'GET', url: '/skills' })).json() as { id: string; agent_count: number }[];
    const countBySkill = new Map(
      skills.map((skill) => {
        return [skill.id, skill.agent_count];
      }),
    );
    expect(countBySkill.get(firstId)).toBe(2);
    expect(countBySkill.get(secondId)).toBe(1);

    const agents = (await app.inject({ method: 'GET', url: '/agents' })).json() as { id: string; skill_count: number }[];
    const countByAgent = new Map(
      agents.map((agent) => {
        return [agent.id, agent.skill_count];
      }),
    );
    expect(countByAgent.get(agentId)).toBe(2);
    expect(countByAgent.get(otherAgentId)).toBe(1);

    const legacy = await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/skills`,
      payload: { skill_ids: [firstId, secondId] },
    });
    expect(legacy.json()).toEqual([
      { agent_id: agentId, skill_id: firstId, order: 0, enabled: true },
      { agent_id: agentId, skill_id: secondId, order: 1, enabled: false },
    ]);

    const emptied = await app.inject({ method: 'PUT', url: `/agents/${agentId}/skills`, payload: { skills: [] } });
    expect(emptied.json()).toEqual([]);

    const ghost = '00000000-0000-0000-0000-000000000000';
    expect((await app.inject({ method: 'GET', url: `/agents/${ghost}/skills` })).statusCode).toBe(404);
  });

  it('POST /skills/import/preview returns a preview, accepts a body over 1 MB, and saves nothing', async () => {
    const before = await pg.handle.db.select().from(t.skills);
    const markdown = `---\nname: flaky-tests\ndescription: Use when a test sleeps.\n---\n${'x'.repeat(900_000)}`;
    const contentBase64 = Buffer.from(markdown, 'utf8').toString('base64');
    expect(contentBase64.length).toBeGreaterThan(1_048_576);

    const response = await app.inject({
      method: 'POST',
      url: '/skills/import/preview',
      payload: { filename: 'flaky-tests.md', content_base64: contentBase64 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.message).toMatch(/longer than 50000/);

    const small = await app.inject({
      method: 'POST',
      url: '/skills/import/preview',
      payload: {
        filename: 'flaky-tests.md',
        content_base64: Buffer.from('---\nname: flaky-tests\ndescription: Use when a test sleeps.\n---\nNo sleeps.').toString('base64'),
      },
    });
    expect(small.statusCode).toBe(200);
    expect(small.json()).toMatchObject({ name: 'flaky-tests', body: 'No sleeps.', skipped_files: [], warnings: [] });

    const wrongType = await app.inject({
      method: 'POST',
      url: '/skills/import/preview',
      payload: { filename: 'run.sh', content_base64: 'ZWNobw==' },
    });
    expect(wrongType.statusCode).toBe(400);

    const after = await pg.handle.db.select().from(t.skills);
    expect(after).toHaveLength(before.length);
  });

  it('a review run puts only skills enabled on the link AND the skill in the prompt, in order', async () => {
    const agentId = await createAgent('Test Quality Reviewer');
    const activeLast = await createSkill('active-last');
    const linkOff = await createSkill('link-off');
    const skillOff = await createSkill('skill-off', { enabled: false });
    const activeFirst = await createSkill('active-first');

    await app.inject({ method: 'PUT', url: `/skills/${activeFirst}`, payload: { body: 'Updated body.' } });
    await app.inject({
      method: 'PUT',
      url: `/agents/${agentId}/skills`,
      payload: {
        skills: [
          { skill_id: activeFirst, enabled: true },
          { skill_id: linkOff, enabled: false },
          { skill_id: skillOff, enabled: true },
          { skill_id: activeLast, enabled: true },
        ],
      },
    });

    const { pr } = await insertPullRequest(pg, workspaceId, 'skills-on');
    llm.calls = [];
    const run = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId } });
    expect(run.statusCode).toBe(200);
    const runId = run.json().runs[0].run_id as string;
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });

    const userPrompt = findUserPrompt(llm);
    expect(userPrompt).toContain('## Skills / rules');
    expect(userPrompt).toContain('### active-first\nUse when reviewing tests. Check active-first.\n\nUpdated body.');
    expect(userPrompt.indexOf('### active-first')).toBeLessThan(userPrompt.indexOf('### active-last'));
    expect(userPrompt).not.toContain('link-off');
    expect(userPrompt).not.toContain('skill-off');

    const trace = (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json();
    expect(
      trace.prompt_assembly.skill_blocks.map((block: { name: string; version: number }) => {
        return [block.name, block.version];
      }),
    ).toEqual([
      ['active-first', 2],
      ['active-last', 1],
    ]);
    const logLines = trace.log.map((line: { msg: string }) => {
      return line.msg;
    });
    expect(logLines).toContain('Loaded skill active-first v2 (~20 tokens)');
    expect(
      logLines.some((line: string) => {
        return line.startsWith('Loaded skill active-last v1');
      }),
    ).toBe(true);
  });

  it('a review run for an agent without active skills leaves the prompt and trace without skills', async () => {
    const agentId = await createAgent('No skills agent');
    const { pr } = await insertPullRequest(pg, workspaceId, 'skills-off');
    llm.calls = [];

    const run = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId } });
    const runId = run.json().runs[0].run_id as string;
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });

    expect(findUserPrompt(llm)).not.toContain('## Skills / rules');

    const trace = (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json();
    expect(trace.prompt_assembly.skills).toBeNull();
    expect(trace.prompt_assembly.skill_blocks).toBeNull();
    expect(
      trace.log.some((line: { msg: string }) => {
        return line.msg === 'No active skills';
      }),
    ).toBe(true);
  });
});

async function insertPullRequest(pg: PgFixture, workspaceId: string, name: string) {
  const [repo] = await pg.handle.db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
    .returning();
  const [pr] = await pg.handle.db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number: 7,
      title: 'Add retries',
      author: 'dev',
      branch: 'feat/retries',
      base: 'main',
      headSha: 'abc123',
      additions: 1,
      deletions: 0,
      filesCount: 1,
      status: 'needs_review',
    })
    .returning();

  return { repo: repo!, pr: pr! };
}

function findUserPrompt(llm: MockLLMProvider): string {
  const call = llm.calls.find((recorded) => {
    return recorded.method === 'completeStructured';
  });
  const messages = (call?.req as { messages: ChatMessage[] } | undefined)?.messages ?? [];
  const userMessage = messages.find((message) => {
    return message.role === 'user';
  });

  return typeof userMessage?.content === 'string' ? userMessage.content : '';
}
