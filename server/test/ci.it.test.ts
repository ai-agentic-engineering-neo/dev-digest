/**
 * Export-to-CI routes against Postgres (SPEC-06 AC-1, 2, 16-25, 28, 38).
 * GitHub is a MockGitHubClient shared as `github` and `githubActions`; the
 * runner bundle is a fake string; the LLM mock must record no call.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { eq } from 'drizzle-orm';
import { MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import { RUNNER_PATH, WORKFLOW_PATH, MEMORY_PATH, CI_BRANCH } from '../src/modules/ci/constants.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const RUNNER = 'console.log("runner");';

type Db = PgFixture['handle']['db'];
type Opts = ConstructorParameters<typeof MockGitHubClient>[0];

d('export to CI routes (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function boot(ghOpts: Opts = {}) {
    const gh = new MockGitHubClient(ghOpts);
    const llm = new MockLLMProvider();
    const app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        github: gh,
        githubActions: gh,
        runnerBundle: { read: async () => RUNNER },
        llm: { openai: llm, anthropic: llm, openrouter: llm },
      },
    });
    return { app, gh, llm };
  }

  async function newRepo(db: Db = pg.handle.db) {
    const name = `ci-${seq++}-${Date.now()}`;
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}`, defaultBranch: 'main' })
      .returning();
    return repo!;
  }

  async function newAgent(name = `CI Agent ${seq++}`) {
    const [a] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId, name, provider: 'openrouter', model: 'm', systemPrompt: 'Review.' })
      .returning();
    return a!;
  }

  const body = (repo: string, extra: object = {}) => ({ repo, post_as: 'github_review', triggers: ['opened'], ...extra });

  it('AC-1: previews five paths for one enabled skill (one disabled link is left out); the runner is not editable', async () => {
    const { app } = await boot();
    const repo = await newRepo();
    const agent = await newAgent();
    const mk = async (name: string, enabled: boolean) => {
      const [s] = await pg.handle.db
        .insert(t.skills)
        .values({ workspaceId, name, description: 'd', type: 'custom', source: 'manual', body: `${name} body`, enabled: true })
        .returning();
      await pg.handle.db.insert(t.agentSkills).values({ agentId: agent.id, skillId: s!.id, order: 0, enabled });
    };
    await mk(`on-${seq}`, true);
    await mk(`off-${seq}`, false);
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/ci/preview`, payload: body(repo.fullName) });
    expect(res.statusCode).toBe(200);
    const files = res.json().files as { path: string; contents: string; editable: boolean }[];
    expect(files).toHaveLength(5);
    const runner = files.find((f) => f.path === RUNNER_PATH)!;
    expect(runner).toMatchObject({ editable: false, contents: '' });
    expect(files.map((f) => f.path)).toEqual(expect.arrayContaining([MEMORY_PATH, WORKFLOW_PATH]));
  });

  it('AC-2 / AC-38: an unknown repository or a foreign agent answers 404 with no GitHub call', async () => {
    const { app, gh } = await boot();
    const agent = await newAgent();
    const unknown = await app.inject({ method: 'POST', url: `/agents/${agent.id}/ci/preview`, payload: body('acme/nope') });
    expect(unknown.statusCode).toBe(404);

    const [ws2] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    const [foreign] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId: ws2!.id, name: 'foreign', provider: 'openrouter', model: 'm', systemPrompt: 'x' })
      .returning();
    const repo = await newRepo();
    for (const [method, url, payload] of [
      ['POST', `/agents/${foreign!.id}/ci/preview`, body(repo.fullName)],
      ['POST', `/agents/${foreign!.id}/export-ci`, body(repo.fullName)],
      ['GET', `/agents/${foreign!.id}/ci/installations`, undefined],
      ['POST', `/agents/${foreign!.id}/ci/update`, undefined],
    ] as const) {
      const res = await app.inject({ method, url, payload });
      expect(res.statusCode, url).toBe(404);
    }
    expect(gh.calls).toHaveLength(0);
  });

  it('AC-17 / AC-18 / AC-16: one commit on devdigest/ci from the default branch, one PR, no LLM call', async () => {
    const { app, gh, llm } = await boot();
    const repo = await newRepo();
    const agent = await newAgent();
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/export-ci`, payload: body(repo.fullName) });
    expect(res.statusCode).toBe(200);
    expect(res.json().pr_url).toBe('https://github.com/mock/mock/pull/1');
    expect(gh.committed).toHaveLength(1);
    expect(gh.committed[0]).toMatchObject({ branch: CI_BRANCH, base: 'main' });
    expect(gh.committed[0]!.files.find((f) => f.path === RUNNER_PATH)!.contents).toBe(RUNNER);
    expect(gh.openedPrs).toHaveLength(1);
    expect(gh.openedPrs[0]).toMatchObject({ head: CI_BRANCH, base: 'main' });
    expect(gh.committed.every((c) => c.branch !== 'main')).toBe(true);
    expect(llm.calls).toHaveLength(0);
  });

  it('AC-19: an edited workflow is committed byte for byte; an edited runner is ignored', async () => {
    const { app, gh } = await boot();
    const repo = await newRepo();
    const agent = await newAgent();
    const edited = '# my workflow\nname: mine\n';
    const res = await app.inject({
      method: 'POST',
      url: `/agents/${agent.id}/export-ci`,
      payload: body(repo.fullName, {
        files: [
          { path: WORKFLOW_PATH, contents: edited },
          { path: RUNNER_PATH, contents: 'evil' },
        ],
      }),
    });
    expect(res.statusCode).toBe(200);
    const files = gh.committed[0]!.files;
    expect(files.find((f) => f.path === WORKFLOW_PATH)!.contents).toBe(edited);
    expect(files.find((f) => f.path === RUNNER_PATH)!.contents).toBe(RUNNER);
  });

  it('AC-20: an open pull request is reused', async () => {
    const { app, gh } = await boot({ openPr: { url: 'https://github.com/acme/x/pull/9' } });
    const repo = await newRepo();
    const agent = await newAgent();
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/export-ci`, payload: body(repo.fullName) });
    expect(res.json().pr_url).toBe('https://github.com/acme/x/pull/9');
    expect(gh.openedPrs).toHaveLength(0);
  });

  it('AC-21 / AC-25: exporting twice keeps one installation with installed_at unchanged', async () => {
    const { app } = await boot();
    const repo = await newRepo();
    const agent = await newAgent();
    const url = `/agents/${agent.id}/export-ci`;
    await app.inject({ method: 'POST', url, payload: body(repo.fullName) });
    const first = await pg.handle.db.select().from(t.ciInstallations).where(eq(t.ciInstallations.agentId, agent.id));
    await app.inject({ method: 'POST', url, payload: body(repo.fullName) });
    const second = await pg.handle.db.select().from(t.ciInstallations).where(eq(t.ciInstallations.agentId, agent.id));
    expect(second).toHaveLength(1);
    expect(second[0]!.installedAt.getTime()).toBe(first[0]!.installedAt.getTime());

    const list = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/ci/installations` })).json();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      repo: repo.fullName,
      target_type: 'gha',
      generator_version: 1,
      state: 'pr_open',
      outdated: false,
      options: { post_as: 'github_review', triggers: ['opened'] },
      latest_run: null,
    });
    expect(list[0].last_checked_at).toEqual(expect.any(String));
  });

  it('AC-22: GitHub refusing the commit answers 502 with its message and stores no installation', async () => {
    const { app } = await boot({ commitError: { status: 403, message: 'Resource not accessible by personal access token' } });
    const repo = await newRepo();
    const agent = await newAgent();
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/export-ci`, payload: body(repo.fullName) });
    expect(res.statusCode).toBe(502);
    expect(res.json().error.code).toBe('github_refused');
    expect(JSON.stringify(res.json())).toContain('Resource not accessible');
    const rows = await pg.handle.db.select().from(t.ciInstallations).where(eq(t.ciInstallations.agentId, agent.id));
    expect(rows).toHaveLength(0);
  });

  it('AC-23: the zip holds the export files, with the full runner, and touches no GitHub call', async () => {
    const { app, gh } = await boot();
    const repo = await newRepo();
    const agent = await newAgent();
    const preview = (await app.inject({ method: 'POST', url: `/agents/${agent.id}/ci/preview`, payload: body(repo.fullName) })).json();
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/export-ci/zip`, payload: body(repo.fullName) });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('application/zip');
    expect(res.headers['content-disposition']).toContain('devdigest-ci.zip');
    const out = unzipSync(new Uint8Array(res.rawPayload));
    expect(Object.keys(out).sort()).toEqual(preview.files.map((f: { path: string }) => f.path).sort());
    expect(strFromU8(out[RUNNER_PATH]!)).toBe(RUNNER);
    expect(strFromU8(out[WORKFLOW_PATH]!)).toBe(preview.files.find((f: { path: string }) => f.path === WORKFLOW_PATH).contents);
    expect(gh.calls).toHaveLength(0);
  });

  it('AC-24: a second agent on the same repository answers 409 naming the first', async () => {
    const { app } = await boot();
    const repo = await newRepo();
    const a = await newAgent('First CI Agent');
    const b = await newAgent('Second CI Agent');
    await app.inject({ method: 'POST', url: `/agents/${a.id}/export-ci`, payload: body(repo.fullName) });
    const res = await app.inject({ method: 'POST', url: `/agents/${b.id}/export-ci`, payload: body(repo.fullName) });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('repo_has_other_agent');
    expect(res.json().error.details).toMatchObject({ agent_id: a.id, agent_name: 'First CI Agent' });
  });

  it('AC-28: update re-exports the outdated installation and leaves current ones alone', async () => {
    const { app, gh } = await boot();
    const repo = await newRepo();
    const agent = await newAgent();
    await app.inject({ method: 'POST', url: `/agents/${agent.id}/export-ci`, payload: body(repo.fullName) });
    const none = await app.inject({ method: 'POST', url: `/agents/${agent.id}/ci/update` });
    expect(none.json().results).toEqual([]);
    expect(gh.committed).toHaveLength(1);

    await pg.handle.db.update(t.agents).set({ ciFailOn: 'any' }).where(eq(t.agents.id, agent.id));
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/ci/update` });
    expect(res.statusCode).toBe(200);
    expect(res.json().results).toHaveLength(1);
    expect(res.json().results[0]).toMatchObject({ repo: repo.fullName, error: null });
    expect(gh.committed).toHaveLength(2);
    const list = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/ci/installations` })).json();
    expect(list[0].outdated).toBe(false);
  });
});
