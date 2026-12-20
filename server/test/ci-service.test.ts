// Covers CiService with in-memory ports:
// - AC-14: no runner bundle -> 409 runner_bundle_missing
// - AC-27: a changed agent makes the installation outdated
// - AC-28: update re-exports only the outdated installation
import { describe, it, expect } from 'vitest';
import type { Agent, Repo } from '@devdigest/shared';
import { CiService } from '../src/modules/ci/service.js';
import { MockGitHubClient } from '../src/adapters/mocks.js';
import { WORKFLOW_PATH, RUNNER_PATH } from '../src/modules/ci/constants.js';
import type { CiStore, StoredInstallation } from '../src/modules/ci/ports.js';

const WS = 'ws1';
const agent = (id: string, over: Partial<Agent> = {}): Agent => ({
  id,
  name: `Agent ${id}`,
  description: '',
  provider: 'openrouter',
  model: 'm',
  system_prompt: 'Review.',
  enabled: true,
  version: 1,
  strategy: 'auto',
  ci_fail_on: 'critical',
  repo_intel: true,
  skill_count: 0,
  ...over,
});
const repo = (name: string): Repo => ({
  id: `r-${name}`,
  workspace_id: WS,
  owner: 'acme',
  name,
  full_name: `acme/${name}`,
  default_branch: 'main',
  clone_path: null,
  last_polled_at: null,
  created_by: null,
});

function setup(runner: string | null = 'console.log(1)') {
  const agents = new Map<string, Agent>([['a1', agent('a1')]]);
  const repos = [repo('widgets'), repo('gadgets')];
  const installs: StoredInstallation[] = [];
  const store: Partial<CiStore> = {
    async upsertInstallation(v) {
      const i = installs.findIndex((x) => x.agent_id === v.agentId && x.repo === v.repo);
      const row: StoredInstallation = {
        id: i >= 0 ? installs[i]!.id : `i${installs.length + 1}`,
        agent_id: v.agentId,
        repo: v.repo,
        target_type: v.target,
        installed_at: new Date('2026-12-01T00:00:00Z'),
        generator_version: v.generatorVersion,
        config_hash: v.configHash,
        pr_url: v.prUrl,
        state: v.state,
        options: v.options,
        last_checked_at: v.checkedAt,
      };
      if (i >= 0) installs[i] = row;
      else installs.push(row);
      return row;
    },
    async installationsForAgent(_ws, id) {
      return installs.filter((x) => x.agent_id === id);
    },
    async installationForRepo(_ws, r) {
      const f = installs.find((x) => x.repo === r);
      return f ? { agent_id: f.agent_id } : undefined;
    },
    async latestRunByInstallation() {
      return new Map();
    },
  };
  const github = new MockGitHubClient();
  const svc = new CiService({
    agents: {
      getById: async (_ws, id) => agents.get(id),
      list: async () => [...agents.values()],
    },
    skills: { effectiveSkills: async () => [] },
    repos: {
      findByFullName: async (_ws, n) => repos.find((r) => r.full_name === n),
      list: async () => repos,
    },
    store: store as CiStore,
    github: async () => github,
    yaml: { stringify: (v) => JSON.stringify(v) },
    zip: { zip: () => new Uint8Array() },
    runner: { read: async () => runner },
    clock: () => new Date('2026-12-20T00:00:00Z'),
  });
  const input = (r: string) => ({
    repo: `acme/${r}`,
    target: 'gha' as const,
    post_as: 'github_review' as const,
    triggers: ['opened' as const],
    action: 'open_pr' as const,
    base: 'main',
    files: [],
  });
  return { svc, agents, github, installs, input };
}

describe('CiService', () => {
  it('AC-14: a missing runner bundle is a 409 runner_bundle_missing', async () => {
    const { svc, input } = setup(null);
    await expect(svc.preview(WS, 'a1', input('widgets'))).rejects.toMatchObject({
      statusCode: 409,
      code: 'runner_bundle_missing',
    });
  });

  it('AC-19: editing only the workflow still commits the files the user did not edit', async () => {
    const { svc, github, input } = setup();
    const edited = '# my workflow\nname: mine\n';
    await svc.export(WS, 'a1', { ...input('widgets'), files: [{ path: WORKFLOW_PATH, contents: edited }] });
    const files = github.committed[0]!.files;
    const paths = files.map((f) => f.path);
    expect(files.find((f) => f.path === WORKFLOW_PATH)!.contents).toBe(edited);
    expect(paths).toContain(RUNNER_PATH);
    expect(paths.some((p) => p.startsWith('.devdigest/agents/'))).toBe(true);
    expect(paths).toContain('.devdigest/memory.jsonl');
  });

  it('AC-27: changing the agent makes the installation outdated', async () => {
    const { svc, agents, input } = setup();
    await svc.export(WS, 'a1', input('widgets'));
    expect((await svc.installations(WS, 'a1'))[0]!.outdated).toBe(false);
    agents.set('a1', agent('a1', { ci_fail_on: 'warning' }));
    expect((await svc.installations(WS, 'a1'))[0]!.outdated).toBe(true);
  });

  it('AC-28: update re-exports only the outdated installation', async () => {
    const { svc, agents, github, installs, input } = setup();
    await svc.export(WS, 'a1', input('widgets'));
    await svc.export(WS, 'a1', input('gadgets'));
    // Make only the second installation stale.
    installs[1]!.config_hash = 'stale';
    const before = github.committed.length;
    const out = await svc.update(WS, 'a1');
    expect(out.results).toHaveLength(1);
    expect(out.results[0]).toMatchObject({ repo: 'acme/gadgets', error: null });
    expect(github.committed.length - before).toBe(1);
  });
});
