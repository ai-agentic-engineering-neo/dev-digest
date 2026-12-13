/**
 * M5 PR Brief — `AgentsRepository.enabledContextAttachments` on a real Postgres (server AC-18).
 * TDD: fails until S2 adds the method.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import * as t from '../src/db/schema.js';
import { AgentsRepository } from '../src/modules/agents/repository.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('AgentsRepository.enabledContextAttachments (Testcontainers pg)', () => {
  let pg: PgFixture;
  let ws: string;
  let otherWs: string;
  let repoA: string;
  let repoB: string;
  let enabledOne: string;
  let enabledTwo: string;
  let disabled: string;
  let foreign: string;

  beforeAll(async () => {
    pg = await startPg();
    const db = pg.handle.db;
    const [w1] = await db.insert(t.workspaces).values({ name: 'ws-brief-src' }).returning();
    const [w2] = await db.insert(t.workspaces).values({ name: 'ws-brief-other' }).returning();
    ws = w1!.id;
    otherWs = w2!.id;
    const repo = async (workspaceId: string, name: string) =>
      (
        await db
          .insert(t.repos)
          .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
          .returning()
      )[0]!.id;
    repoA = await repo(ws, 'brief-a');
    repoB = await repo(ws, 'brief-b');
    const foreignRepo = await repo(otherWs, 'brief-foreign');
    const agent = async (workspaceId: string, name: string, enabled: boolean) =>
      (
        await db
          .insert(t.agents)
          .values({ workspaceId, name, provider: 'openai', model: 'gpt-4.1', systemPrompt: 'Review.', enabled })
          .returning()
      )[0]!.id;
    enabledOne = await agent(ws, 'enabled-one', true);
    enabledTwo = await agent(ws, 'enabled-two', true);
    disabled = await agent(ws, 'disabled', false);
    foreign = await agent(otherWs, 'foreign', true);
    await db.insert(t.agentContextDocs).values([
      { agentId: enabledOne, repoId: repoA, path: 'docs/b.md', order: 0 },
      { agentId: enabledOne, repoId: repoA, path: 'docs/a.md', order: 1 },
      { agentId: enabledTwo, repoId: repoA, path: 'docs/a.md', order: 0 },
      { agentId: disabled, repoId: repoA, path: 'docs/disabled.md', order: 0 },
      { agentId: enabledOne, repoId: repoB, path: 'docs/other-repo.md', order: 0 },
      { agentId: foreign, repoId: foreignRepo, path: 'docs/foreign.md', order: 0 },
    ]);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('server AC-18: returns agent ids and paths of enabled agents for the repository, ordered by path', async () => {
    const repo = new AgentsRepository(pg.handle.db);
    const rows = await repo.enabledContextAttachments(ws, repoA);
    expect(rows.map((r) => r.path)).toEqual(['docs/a.md', 'docs/a.md', 'docs/b.md']);
    expect(rows).toHaveLength(3);
    expect(rows).toEqual(
      expect.arrayContaining([
        { agentId: enabledOne, path: 'docs/a.md' },
        { agentId: enabledTwo, path: 'docs/a.md' },
        { agentId: enabledOne, path: 'docs/b.md' },
      ]),
    );
    expect(Object.keys(rows[0]!).sort()).toEqual(['agentId', 'path']);
  });

  it('server AC-18: excludes a disabled agent, another repository and another workspace', async () => {
    const repo = new AgentsRepository(pg.handle.db);
    const paths = (await repo.enabledContextAttachments(ws, repoA)).map((r) => r.path);
    expect(paths).not.toContain('docs/disabled.md');
    expect(paths).not.toContain('docs/other-repo.md');
    expect(paths).not.toContain('docs/foreign.md');
    expect((await repo.enabledContextAttachments(ws, repoB)).map((r) => r.path)).toEqual(['docs/other-repo.md']);
    expect(await repo.enabledContextAttachments(otherWs, repoA)).toEqual([]);
  });
});
