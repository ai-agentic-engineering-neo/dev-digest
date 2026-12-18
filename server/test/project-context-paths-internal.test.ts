import { describe, it, expect } from 'vitest';
import { ProjectContextService } from '../src/modules/project-context/service.js';
import type { DocumentSource, ProjectContextRepository } from '../src/modules/project-context/ports.js';

function build(discovered: { path: string; size: number }[] | null, clonePath: string | null = '/clone') {
  let reads = 0;
  const repo = {
    findRepo: async (ws: string, id: string) => (ws === 'ws' && id === 'r' ? { id, clonePath } : null),
  } as unknown as ProjectContextRepository;
  const docs = {
    discover: async () => discovered,
    readText: async () => (reads++, { ok: true, text: 'x' }),
    readTextVersioned: async () => (reads++, { ok: true, text: 'x' }),
  } as unknown as DocumentSource;
  const service = new ProjectContextService({ repo, docs, tokens: { count: (t) => t.length } });
  return { service, reads: () => reads };
}

describe('listDocumentPaths', () => {
  it('AC-9 returns discovered paths and never reads file content', async () => {
    const { service, reads } = build([
      { path: 'a.md', size: 1 },
      { path: 'docs/b.md', size: 2 },
    ]);
    expect(await service.listDocumentPaths('ws', 'r')).toEqual(['a.md', 'docs/b.md']);
    expect(reads()).toBe(0);
  });

  it('AC-9 rejects when the repo is not cloned', async () => {
    const { service } = build(null);
    await expect(service.listDocumentPaths('ws', 'r')).rejects.toMatchObject({ code: 'repo_not_cloned' });
  });
});
