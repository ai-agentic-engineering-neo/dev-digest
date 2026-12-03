/**
 * ConventionsService — hermetic application-layer test (OA-T1): in-memory port
 * fakes (read-only service, so no UnitOfWork). No DB, no git, no network.
 */
import { describe, it, expect } from 'vitest';
import type { RepoRef } from '@devdigest/shared';
import { MockGitClient } from '../src/adapters/mocks.js';
import { ConventionsService } from '../src/modules/conventions/service.js';
import type { ConventionFileSource, ConventionIndexReader, RepoLookup } from '../src/modules/conventions/ports.js';
import type { IndexView } from '../src/modules/conventions/types.js';
import { MAX_FILE_CHARS, MAX_TOTAL_CHARS } from '../src/modules/conventions/constants.js';
import { NotFoundError } from '../src/platform/errors.js';

const WS = 'ws-1';
const REPO = { id: 'repo-1', owner: 'acme', name: 'api' };

class FakeRepos implements RepoLookup {
  async repoCoords(ws: string, id: string) {
    if (ws !== WS || id !== REPO.id) throw new NotFoundError('Repo not found');
    return REPO;
  }
}

class FakeIndex implements ConventionIndexReader {
  stateCalls = 0;
  constructor(
    private state: IndexView = { status: 'full' },
    private samples: string[] | Error = [],
  ) {}
  async getIndexState() {
    this.stateCalls += 1;
    return this.state;
  }
  async getConventionSamples(_id: string, n: number) {
    if (this.samples instanceof Error) throw this.samples;
    return this.samples.slice(0, n + 3); // a leaky source: the service must still cap
  }
}

class FakeFiles implements ConventionFileSource {
  reads: string[] = [];
  constructor(
    private listed: { path: string; bytes: number }[] | Error,
    private contents: Record<string, string | Error> = {},
  ) {}
  async listFiles(_repo: RepoRef, _patterns: string[]) {
    if (this.listed instanceof Error) throw this.listed;
    return this.listed;
  }
  async readFile(_repo: RepoRef, path: string) {
    this.reads.push(path);
    const c = this.contents[path];
    if (c instanceof Error) throw c;
    return c ?? '';
  }
}

function make(parts: { index?: FakeIndex; files: ConventionFileSource }) {
  const warnings: unknown[] = [];
  const service = new ConventionsService({
    repos: new FakeRepos(),
    index: parts.index ?? new FakeIndex(),
    files: parts.files,
    log: { warn: (obj) => warnings.push(obj) },
  });
  return { service, warnings };
}

describe('ConventionsService.forRepo', () => {
  it('returns index status, capped samples and prioritised convention files (patterns reach the git port)', async () => {
    const git = new MockGitClient({
      files: {
        'src/app.ts': 'not a convention file',
        '.editorconfig': 'root = true',
        'CLAUDE.md': '# Rules\nUse tabs.',
        'docs/CONTRIBUTING-huge.md': 'x',
      },
    });
    const samples = Array.from({ length: 20 }, (_, i) => `src/f${i}.ts`);
    const { service } = make({
      index: new FakeIndex({ status: 'partial', degradedReason: 'budget' }, samples),
      files: git,
    });

    const out = await service.forRepo(WS, REPO.id);

    expect(out.full_name).toBe('acme/api');
    expect(out.repo_id).toBe(REPO.id);
    expect(out.index).toEqual({ status: 'partial', degraded: true, reason: 'budget' });
    expect(out.samples.length).toBeLessThanOrEqual(12);
    expect(out.clone_available).toBe(true);
    expect(out.files.map((f) => f.path)).toEqual(['CLAUDE.md', 'docs/CONTRIBUTING-huge.md', '.editorconfig']);
    expect(out.files[0]).toMatchObject({ source: 'agent_instructions', content: '# Rules\nUse tabs.', truncated: false });
    expect(JSON.stringify(out)).not.toContain('/mock/clones'); // no clone path leaks
  });

  it('no clone is a partial result (clone_available:false, no files), not an error, and nothing is read', async () => {
    const files = new FakeFiles(new Error('ENOENT: /secret/clone/path'));
    const { service, warnings } = make({ files });

    const out = await service.forRepo(WS, REPO.id);

    expect(out.clone_available).toBe(false);
    expect(out.files).toEqual([]);
    expect(out.omitted_files).toEqual([]);
    expect(files.reads).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(JSON.stringify(warnings)).not.toContain('/secret/clone/path');
  });

  it('survives failing samples and unreadable/empty files', async () => {
    const files = new FakeFiles(
      [
        { path: 'AGENTS.md', bytes: 5 },
        { path: 'CLAUDE.md', bytes: 5 },
        { path: 'CONTRIBUTING.md', bytes: 0 },
      ],
      { 'AGENTS.md': new Error('escaped checkout'), 'CLAUDE.md': 'ok', 'CONTRIBUTING.md': '' },
    );
    const { service } = make({ index: new FakeIndex({ status: 'full' }, new Error('index down')), files });

    const out = await service.forRepo(WS, REPO.id);

    expect(out.samples).toEqual([]);
    expect(out.files.map((f) => f.path)).toEqual(['CLAUDE.md']);
  });

  it('applies the per-file and total budgets; oversize files are listed, never read', async () => {
    const listed = [
      { path: 'CLAUDE.md', bytes: 9_000 },
      { path: 'AGENTS.md', bytes: 9_000 },
      { path: 'CONTRIBUTING.md', bytes: 9_000 },
      { path: 'docs/CONTRIBUTING.md', bytes: 9_000 },
      { path: 'docs/CONTRIBUTING-big.md', bytes: 70_000 },
    ];
    const long = 'y'.repeat(9_000);
    const files = new FakeFiles(listed, Object.fromEntries(listed.map((l) => [l.path, long])));
    const { service } = make({ files });

    const out = await service.forRepo(WS, REPO.id);

    expect(files.reads).not.toContain('docs/CONTRIBUTING-big.md');
    expect(out.files.every((f) => f.content.length <= MAX_FILE_CHARS && f.truncated)).toBe(true);
    expect(out.files.reduce((n, f) => n + f.content.length, 0)).toBeLessThanOrEqual(MAX_TOTAL_CHARS);
    expect(out.omitted_files).toContain('docs/CONTRIBUTING-big.md');
    expect(out.files.length + out.omitted_files.length).toBe(5);
  });

  it('unknown repo / other workspace → NotFoundError before touching the index or the clone', async () => {
    const index = new FakeIndex();
    const files = new FakeFiles([]);
    const { service } = make({ index, files });

    await expect(service.forRepo('other-ws', REPO.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.forRepo(WS, 'nope')).rejects.toBeInstanceOf(NotFoundError);
    expect(index.stateCalls).toBe(0);
    expect(files.reads).toEqual([]);
  });
});
