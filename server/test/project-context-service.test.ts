/**
 * M5 project context — service against hand-written in-memory ports, plus the
 * globs config (server AC-1, 2, 3, 7, 9, 11, 18, 19). No Postgres, no buildApp.
 * TDD: fails until S7, S9 and S10 exist.
 */
import { describe, it, expect } from 'vitest';
import { ProjectContextService } from '../src/modules/project-context/service.js';
import type { AgentContextUsage, ContextRepoLookup, DocFileSystem, SkillContextUsage } from '../src/modules/project-context/ports.js';
import { loadConfig } from '../src/platform/config.js';
import { NotFoundError } from '../src/platform/errors.js';

const DB = 'postgres://u@localhost/db';
const DEFAULTS = loadConfig({ DATABASE_URL: DB }).projectContextGlobs;
const WS = 'ws-1';
const REPO = 'repo-1';

type Row = { owner: string; name: string; clone_path: string | null };

function makeRepos(row: Row | undefined): ContextRepoLookup {
  return { getById: async () => row };
}

/** In-memory clone: path -> content. A null content makes `read` refuse. */
function makeFs(files: Record<string, string | null>, opts: { exists?: boolean } = {}): DocFileSystem {
  return {
    exists: async () => opts.exists ?? true,
    walk: async () =>
      Object.entries(files).map(([path, c]) => ({ path, size: Buffer.byteLength(c ?? '') })),
    readHead: async (_root, rel, bytes) => {
      const c = files[rel];
      return c == null ? null : c.slice(0, bytes);
    },
    read: async (_root, rel) => files[rel] ?? null,
  };
}

const CLONED: Row = { owner: 'acme', name: 'api', clone_path: '/clones/acme/api' };

type Usage = Awaited<ReturnType<AgentContextUsage['contextUsage']>>;

/** In-memory usage ports that count their calls. */
function makeUsage(
  data: Usage = { direct: [], links: [] },
  enabled: string[] = [],
  skillDocs: Map<string, string[]> = new Map(),
) {
  const calls = { contextUsage: 0, enabledIds: 0, contextPathsForSkills: 0 };
  const agents: AgentContextUsage = {
    contextUsage: async () => {
      calls.contextUsage++;
      return data;
    },
  };
  const skills: SkillContextUsage = {
    enabledIds: async (ids) => {
      calls.enabledIds++;
      return ids.filter((id) => enabled.includes(id));
    },
    contextPathsForSkills: async () => {
      calls.contextPathsForSkills++;
      return skillDocs;
    },
  };
  return { calls, usage: { agents, skills } };
}

function service(
  files: Record<string, string | null>,
  globs: readonly string[] = DEFAULTS,
  row: Row | null = CLONED,
  opts: { exists?: boolean } = {},
  usage: ReturnType<typeof makeUsage>['usage'] = makeUsage().usage,
) {
  return new ProjectContextService({
    usage,
    repos: makeRepos(row ?? undefined),
    fs: makeFs(files, opts),
    head: async () => 'deadbeef',
    globs,
  });
}

describe('loadConfig projectContextGlobs', () => {
  it('defaults to the two default globs when unset or blank', () => {
    expect(DEFAULTS).toEqual(['**/{specs,docs,insights}/**/*.md', '**/INSIGHTS.md']);
    expect(loadConfig({ DATABASE_URL: DB, PROJECT_CONTEXT_GLOBS: '  ; ' }).projectContextGlobs).toEqual(DEFAULTS);
  });

  it('splits on ; and trims', () => {
    const cfg = loadConfig({ DATABASE_URL: DB, PROJECT_CONTEXT_GLOBS: 'notes/**/*.md; a/{b,c}/*.md ;' });
    expect(cfg.projectContextGlobs).toEqual(['notes/**/*.md', 'a/{b,c}/*.md']);
  });
});

describe('ProjectContextService.list', () => {
  it('returns path, type, title, size and estimated tokens for each match', async () => {
    const files = {
      'specs/a.md': '# Spec A\nbody',
      'docs/x/y/b.md': 'no heading here!!',
      'src/skip.md': '# nope',
      'docs/c.txt': 'x',
    };
    const listing = await service(files).list(WS, REPO);
    expect(listing.reason).toBeNull();
    expect(listing.truncated).toBe(false);
    expect(listing.globs).toEqual(DEFAULTS);
    expect(listing.documents).toEqual([
      {
        path: 'docs/x/y/b.md',
        type: 'doc',
        title: 'b.md',
        size_bytes: 17,
        tokens: 5,
        used_by: [],
        used_by_count: 0,
      },
      {
        path: 'specs/a.md',
        type: 'spec',
        title: 'Spec A',
        size_bytes: 13,
        tokens: 4,
        used_by: [],
        used_by_count: 0,
      },
    ]);
  });

  it('puts direct and inherited agents on the right documents with a count', async () => {
    const ann = { id: 'a1', name: 'Ann' };
    const bob = { id: 'b1', name: 'Bob' };
    const { usage } = makeUsage(
      { direct: [{ agent: bob, path: 'specs/a.md' }], links: [{ agent: ann, skillId: 's1' }] },
      ['s1'],
      new Map([['s1', ['specs/a.md', 'docs/x/y/b.md']]]),
    );
    const listing = await service({ 'specs/a.md': '# A', 'docs/x/y/b.md': 'b' }, DEFAULTS, CLONED, {}, usage).list(WS, REPO);
    const byPath = Object.fromEntries(listing.documents.map((d) => [d.path, d]));
    expect(byPath['specs/a.md']?.used_by).toEqual([ann, bob]);
    expect(byPath['specs/a.md']?.used_by_count).toBe(2);
    expect(byPath['docs/x/y/b.md']?.used_by).toEqual([ann]);
    expect(byPath['docs/x/y/b.md']?.used_by_count).toBe(1);
  });

  it('does not look up usage when there is no clone', async () => {
    const { usage, calls } = makeUsage();
    const listing = await service({}, DEFAULTS, CLONED, { exists: false }, usage).list(WS, REPO);
    expect(listing.documents).toEqual([]);
    expect(calls.contextUsage).toBe(0);
  });

  it('reads usage a fixed number of times for three documents', async () => {
    const { usage, calls } = makeUsage({ direct: [], links: [{ agent: { id: 'a1', name: 'Ann' }, skillId: 's1' }] }, ['s1']);
    const files = { 'docs/a.md': '#a', 'docs/b.md': '#b', 'docs/c.md': '#c' };
    const listing = await service(files, DEFAULTS, CLONED, {}, usage).list(WS, REPO);
    expect(listing.documents).toHaveLength(3);
    expect(calls).toEqual({ contextUsage: 1, enabledIds: 1, contextPathsForSkills: 1 });
  });

  it('lists only custom-glob files when PROJECT_CONTEXT_GLOBS is set', async () => {
    const globs = loadConfig({ DATABASE_URL: DB, PROJECT_CONTEXT_GLOBS: 'notes/**/*.md' }).projectContextGlobs;
    const listing = await service({ 'notes/a.md': '# N', 'docs/a.md': '# D' }, globs).list(WS, REPO);
    expect(listing.documents.map((d) => d.path)).toEqual(['notes/a.md']);
    expect(listing.globs).toEqual(['notes/**/*.md']);
  });

  it('answers no_clone with an empty list when clone_path is null', async () => {
    const listing = await service({ 'docs/a.md': '#' }, DEFAULTS, { ...CLONED, clone_path: null }).list(WS, REPO);
    expect(listing).toEqual({ documents: [], truncated: false, reason: 'no_clone', globs: DEFAULTS });
  });

  it('answers no_clone when the clone directory is missing on disk', async () => {
    const listing = await service({ 'docs/a.md': '#' }, DEFAULTS, CLONED, { exists: false }).list(WS, REPO);
    expect(listing.reason).toBe('no_clone');
    expect(listing.documents).toEqual([]);
  });

  it('caps at 1000 documents by path and flags truncation', async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 1001; i++) files[`docs/f${String(i).padStart(4, '0')}.md`] = '# t';
    const listing = await service(files).list(WS, REPO);
    expect(listing.documents).toHaveLength(1000);
    expect(listing.truncated).toBe(true);
    expect(listing.documents[0]?.path).toBe('docs/f0000.md');
  });

  it('rejects an unknown repository with NotFoundError', async () => {
    await expect(service({}, DEFAULTS, null).list(WS, REPO)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('ProjectContextService.listedPaths', () => {
  it('is empty with no clone and the listed set otherwise', async () => {
    const files = { 'docs/a.md': '# A' };
    expect((await service(files).listedPaths(WS, REPO)).has('docs/a.md')).toBe(true);
    const none = await service(files, DEFAULTS, { ...CLONED, clone_path: null }).listedPaths(WS, REPO);
    expect(none.size).toBe(0);
  });
});

describe('ProjectContextService.readFile', () => {
  it('returns the content of a listed document', async () => {
    const out = await service({ 'docs/a.md': '# A\nhello' }).readFile(WS, REPO, 'docs/a.md');
    expect(out).toEqual({ path: 'docs/a.md', content: '# A\nhello' });
  });

  it.each(['../../etc/passwd', 'other/x.md'])('rejects the unlisted path %s with NotFoundError', async (p) => {
    await expect(service({ 'docs/a.md': '# A', 'other/x.md': 'x' }).readFile(WS, REPO, p)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

describe('ProjectContextService.readForRun', () => {
  it('returns null content for a refused path and the clone commit', async () => {
    const svc = service({ 'docs/a.md': 'AAA', 'docs/gone.md': null });
    const out = await svc.readForRun(WS, REPO, ['docs/a.md', 'docs/gone.md']);
    expect(out).toEqual({
      cloned: true,
      commit: 'deadbeef',
      docs: [
        { path: 'docs/a.md', content: 'AAA' },
        { path: 'docs/gone.md', content: null },
      ],
    });
  });

  it('reports cloned false with null content when there is no clone', async () => {
    const svc = service({ 'docs/a.md': 'AAA' }, DEFAULTS, { ...CLONED, clone_path: null });
    const out = await svc.readForRun(WS, REPO, ['docs/a.md']);
    expect(out).toEqual({ cloned: false, commit: null, docs: [{ path: 'docs/a.md', content: null }] });
  });
});
