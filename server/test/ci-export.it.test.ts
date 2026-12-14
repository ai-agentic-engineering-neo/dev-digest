import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitHubClient, MockRunnerBundleSource } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const REPO = 'acme/payments-api';
const TOKEN_LIKE = 'ghp_SECRETSECRETSECRET';
const WORKFLOW_PATH = '.github/workflows/devdigest-review.yml';

d('CI export (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let workspaceId: string;
  let github: MockGitHubClient;
  let bundle: MockRunnerBundleSource;
  const db = () => pg.handle.db;

  // The bundle source is read through a getter so each test can swap it.
  const holder = { bundle: new MockRunnerBundleSource('// bundle\n') as MockRunnerBundleSource };

  beforeAll(async () => {
    pg = await startPg();
    await seed(db());
    const [ws] = await db().select().from(t.workspaces);
    workspaceId = ws!.id;
    github = new MockGitHubClient();
    bundle = holder.bundle;
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: db(),
      overrides: {
        secrets: { get: async () => TOKEN_LIKE } as never,
        github,
        githubActions: github,
        runnerBundle: { read: () => holder.bundle.read(), get location() { return holder.bundle.location; } },
      },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  async function newAgent(over: Record<string, unknown> = {}) {
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: {
        name: `CI Agent ${randomUUID().slice(0, 6)}`,
        provider: 'openrouter',
        model: 'deepseek/deepseek-v4-flash',
        system_prompt: 'Review carefully',
        ...over,
      },
    });
    const agent = res.json() as { id: string; name: string };
    const [user] = await db().select().from(t.users);
    const name = `repo-${randomUUID().slice(0, 8)}`;
    await db().insert(t.repos).values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}`, createdBy: user!.id });
    repoOf.set(agent.id, `acme/${name}`);
    return agent;
  }

  // Every agent gets its own repo: one agent per repository.
  const repoOf = new Map<string, string>();
  const body = (agentId: string, extra: object = {}) => ({
    repo: repoOf.get(agentId) ?? REPO,
    triggers: ['opened', 'synchronize'],
    post_as: 'github_review',
    ...extra,
  });
  const install = (id: string, extra: object = {}) =>
    app.inject({ method: 'POST', url: `/agents/${id}/export-ci`, payload: body(id, extra) });
  const installations = (agentId: string) =>
    db().select().from(t.ciInstallations).where(eq(t.ciInstallations.agentId, agentId));

  it('answers 404 / 422 for unknown agent, unknown repo, and invalid bodies', async () => {
    const agent = await newAgent();
    const unknownAgent = await app.inject({ method: 'POST', url: `/agents/${randomUUID()}/export-ci/preview`, payload: body('none') });
    const unknownRepo = await app.inject({ method: 'POST', url: `/agents/${agent.id}/export-ci/preview`, payload: body(agent.id, { repo: 'nobody/nothing' }) });
    const noTriggers = await app.inject({ method: 'POST', url: `/agents/${agent.id}/export-ci/preview`, payload: body(agent.id, { triggers: [] }) });
    const badRepo = await app.inject({ method: 'POST', url: `/agents/${agent.id}/export-ci/preview`, payload: body(agent.id, { repo: 'not a repo' }) });
    // REQ-62: unknown agent / repo → 404; invalid input → 422 before the handler.
    expect([unknownAgent.statusCode, unknownRepo.statusCode, noTriggers.statusCode, badRepo.statusCode]).toEqual([404, 404, 422, 422]);
  });

  it('answers 409 for a disabled agent and a non-openrouter agent', async () => {
    const disabled = await newAgent();
    await app.inject({ method: 'PUT', url: `/agents/${disabled.id}`, payload: { enabled: false } });
    const openai = await newAgent({ provider: 'openai', model: 'gpt-4.1' });
    const a = await app.inject({ method: 'POST', url: `/agents/${disabled.id}/export-ci/preview`, payload: body(disabled.id) });
    const b = await app.inject({ method: 'POST', url: `/agents/${openai.id}/export-ci/preview`, payload: body(openai.id) });
    // REQ-06 / REQ-68.
    expect(a.statusCode).toBe(409);
    expect(a.json().error.code).toBe('agent_disabled');
    expect(b.statusCode).toBe(409);
    expect(b.json().error.code).toBe('unsupported_provider');
  });

  it('returns the six file kinds, filtering skills to enabled ones and memory by scope', async () => {
    const agent = await newAgent();
    const [on] = await db().insert(t.skills).values({ workspaceId, name: 'Gate One', description: 'd', type: 'custom', source: 'manual', body: 'ONE', enabled: true }).returning();
    const [off] = await db().insert(t.skills).values({ workspaceId, name: 'Gate Off', description: 'd', type: 'custom', source: 'manual', body: 'OFF', enabled: false }).returning();
    await db().insert(t.agentSkills).values([
      { agentId: agent.id, skillId: on!.id, order: 0 },
      { agentId: agent.id, skillId: off!.id, order: 1 },
    ]);
    const [repoRow] = await db().select().from(t.repos).where(eq(t.repos.fullName, repoOf.get(agent.id)!));
    await db().insert(t.memory).values([
      { workspaceId, scope: 'global', kind: 'fact', content: 'G-MEM' },
      { workspaceId, scope: 'repo', repoId: repoRow!.id, kind: 'fact', content: 'R-MEM' },
      { workspaceId, scope: 'team', kind: 'fact', content: 'T-MEM' },
    ]);
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/export-ci/preview`, payload: body(agent.id) });
    const files = res.json().files as { path: string; contents: string; editable: boolean }[];
    // REQ-07 / REQ-71: only the enabled skill gets a file.
    expect(files.map((f) => f.path)).toEqual([
      expect.stringMatching(/^\.devdigest\/agents\/ci-agent-.*\.yaml$/),
      '.devdigest/skills/gate-one.md',
      '.devdigest/memory.jsonl',
      '.devdigest/runner/index.js',
      WORKFLOW_PATH,
    ]);
    const memory = files.find((f) => f.path.endsWith('memory.jsonl'))!.contents;
    // REQ-10: global + this repo's entries, no team scope.
    expect(memory).toContain('G-MEM');
    expect(memory).toContain('R-MEM');
    expect(memory).not.toContain('T-MEM');
    // Preview writes nothing.
    expect(await installations(agent.id)).toHaveLength(0);
    // REQ-63: no token string in the response.
    expect(res.body).not.toContain(TOKEN_LIKE);
  });

  it('refuses preview and export with 503 and no rows when the bundle is missing', async () => {
    const agent = await newAgent();
    holder.bundle = new MockRunnerBundleSource(null);
    try {
      const pre = await app.inject({ method: 'POST', url: `/agents/${agent.id}/export-ci/preview`, payload: body(agent.id) });
      const ins = await install(agent.id);
      // REQ-12.
      expect([pre.statusCode, ins.statusCode]).toEqual([503, 503]);
      expect(pre.json().error.code).toBe('runner_bundle_missing');
      expect(await installations(agent.id)).toHaveLength(0);
    } finally {
      holder.bundle = bundle;
    }
  });

  it('opens a PR on devdigest/ci against the repo default branch, reuses it, and keeps one installation', async () => {
    const agent = await newAgent();
    const before = github.openedPrs.length;
    const first = await install(agent.id);
    expect(first.statusCode).toBe(200);
    const commit = github.committed.at(-1)!;
    // REQ-27: branch + base come from the server, never the client.
    expect(commit.branch).toBe('devdigest/ci');
    expect(commit.base).toBe('main');
    expect(github.openedPrs).toHaveLength(before + 1);
    expect(github.openedPrs.at(-1)).toMatchObject({ title: 'Add DevDigest CI review', head: 'devdigest/ci', base: 'main' });
    // REQ-29: all generated paths are committed (overwriting existing ones).
    expect(commit.files.map((f) => f.path)).toEqual(first.json().files.map((f: { path: string }) => f.path));

    const second = await install(agent.id);
    // REQ-28: second install adds a commit but no second PR; same URL.
    expect(github.openedPrs).toHaveLength(before + 1);
    expect(second.json().pr_url).toBe(first.json().pr_url);
    // REQ-34: still exactly one installation.
    expect(await installations(agent.id)).toHaveLength(1);
    expect(first.body).not.toContain(TOKEN_LIKE);
  });

  it('answers 409 repo_has_other_agent when another agent owns the repo', async () => {
    const owner = await newAgent();
    expect((await install(owner.id)).statusCode).toBe(200);
    const other = await newAgent();
    const res = await install(other.id, { repo: repoOf.get(owner.id) });
    // REQ-67.
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('repo_has_other_agent');
    expect(await installations(other.id)).toHaveLength(0);
  });

  it('commits an edited workflow verbatim', async () => {
    const agent = await newAgent();
    await install(agent.id, { workflow: '# hand edited\n' });
    const wf = github.committed.at(-1)!.files.find((f) => f.path === WORKFLOW_PATH)!;
    // REQ-25: installed as given, not re-validated.
    expect(wf.contents).toBe('# hand edited\n');
  });

  it('records no installation when GitHub fails, and a retry opens one PR', async () => {
    const agent = await newAgent();
    const before = github.openedPrs.length;
    github.failOn.commitFiles = new Error('boom');
    const failed = await install(agent.id);
    // REQ-32: error surfaced, nothing recorded.
    expect(failed.statusCode).toBe(502);
    expect(failed.json().error.code).toBe('github_error');
    expect(await installations(agent.id)).toHaveLength(0);
    delete github.failOn.commitFiles;
    const retry = await install(agent.id);
    expect(retry.statusCode).toBe(200);
    expect(github.openedPrs).toHaveLength(before + 1);
    expect(await installations(agent.id)).toHaveLength(1);
  });

  it('maps a missing token to 400 github_token_missing and keeps the zip option', async () => {
    const agent = await newAgent();
    const app2 = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: db(),
      overrides: { secrets: { get: async () => undefined } as never, runnerBundle: new MockRunnerBundleSource('// b') },
    });
    try {
      const pr = await app2.inject({ method: 'POST', url: `/agents/${agent.id}/export-ci`, payload: body(agent.id) });
      // REQ-30: names the missing token.
      expect(pr.statusCode).toBe(400);
      expect(pr.json().error.code).toBe('github_token_missing');
      const zip = await app2.inject({ method: 'POST', url: `/agents/${agent.id}/export-ci`, payload: body(agent.id, { action: 'files' }) });
      // The zip path needs no token and returns the files.
      expect(zip.statusCode).toBe(200);
      expect(zip.json().pr_url).toBeNull();
    } finally {
      await app2.close();
    }
  });

  it('update commits everything except the workflow, with the same yaml path after a rename', async () => {
    const agent = await newAgent();
    const first = await install(agent.id);
    const yamlPath = first.json().files[0].path as string;
    await app.inject({ method: 'PUT', url: `/agents/${agent.id}`, payload: { name: `Renamed ${randomUUID().slice(0, 6)}` } });
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/ci/update` });
    expect(res.statusCode).toBe(200);
    const commit = github.committed.at(-1)!;
    // REQ-43: the installed workflow is left alone.
    expect(commit.files.some((f) => f.path === WORKFLOW_PATH)).toBe(false);
    // REQ-70: a rename does not leave a second yaml.
    expect(commit.files[0]!.path).toBe(yamlPath);
    expect(res.json().results[0]).toMatchObject({ repo: repoOf.get(agent.id), error: null });
    const [row] = await installations(agent.id);
    // The stored name follows the rename (used to validate artifacts).
    expect(row!.manifestName).toMatch(/^Renamed /);
  });

  it('update reports a per-repo error and answers 409 without installations', async () => {
    const none = await newAgent();
    const empty = await app.inject({ method: 'POST', url: `/agents/${none.id}/ci/update` });
    // No installation → 409 no_installations.
    expect(empty.statusCode).toBe(409);
    expect(empty.json().error.code).toBe('no_installations');

    const agent = await newAgent();
    await install(agent.id);
    github.failOn.commitFiles = new Error('nope');
    try {
      const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/ci/update` });
      // The failure is reported inside the 200 result.
      expect(res.statusCode).toBe(200);
      expect(res.json().results[0].error).toBe('nope');
      expect(res.json().results[0].pr_url).toBeNull();
    } finally {
      delete github.failOn.commitFiles;
    }
  });

  it('lists installations with no latest run yet on the overview', async () => {
    const agent = await newAgent();
    await install(agent.id);
    const res = await app.inject({ method: 'GET', url: `/agents/${agent.id}/ci` });
    // REQ-38: an installation with no ingested run has latest_run null.
    expect(res.json().installations).toMatchObject([{ repo: repoOf.get(agent.id), target_type: 'gha', latest_run: null }]);
  });
});
