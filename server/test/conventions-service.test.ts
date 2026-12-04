import { describe, it, expect, vi } from 'vitest';
import type { ConventionCandidate, ConventionDraft } from '@devdigest/shared';
import { ConventionsService } from '../src/modules/conventions/service.js';
import type {
  ConventionRepo,
  ConventionStore,
  ConventionsLlm,
  ExtractionRequest,
} from '../src/modules/conventions/ports.js';
import { ConflictError, NotFoundError } from '../src/platform/errors.js';

const WS = 'ws-1';
const REPO: ConventionRepo = { id: 'repo-1', owner: 'acme', name: 'api', clonePath: '/clones/acme/api' };

const FILES: Record<string, string> = {
  'tsconfig.json': '{ "compilerOptions": { "strict": true } }',
  'src/lib/redis.ts': 'export const redis = new Redis(config.redisUrl);',
};

function fakeStore(repo: ConventionRepo | null = REPO) {
  const rows: ConventionCandidate[] = [];
  const store: ConventionStore = {
    findRepo: vi.fn(async () => repo ?? undefined),
    listByRepo: vi.fn(async () => rows),
    replaceForRepo: vi.fn(async (_ws, _repo, drafts: ConventionDraft[]) => {
      rows.splice(0, rows.length, ...drafts.map((d, i) => ({ ...d, id: `c${i}`, accepted: false })));
      return rows;
    }),
    update: vi.fn(async () => undefined),
    setAcceptedForRepo: vi.fn(async () => undefined),
    delete: vi.fn(async (_ws, id: string) => {
      const i = rows.findIndex((r) => r.id === id);
      if (i < 0) return false;
      rows.splice(i, 1);
      return true;
    }),
  };
  return store;
}

function make(opts: {
  store?: ConventionStore;
  samples?: string[];
  files?: Record<string, string>;
  drafts?: ConventionDraft[];
}) {
  const requests: ExtractionRequest[] = [];
  const llm: ConventionsLlm = {
    extract: vi.fn(async (_ws, req) => {
      requests.push(req);
      return opts.drafts ?? [];
    }),
  };
  const files = opts.files ?? FILES;
  const service = new ConventionsService({
    store: opts.store ?? fakeStore(),
    files: { read: async (_repo, path) => files[path] ?? null },
    samples: { getConventionSamples: async () => opts.samples ?? ['src/lib/redis.ts'] },
    llm,
  });
  return { service, llm, requests };
}

describe('ConventionsService.extract', () => {
  it('404s for an unknown repo', async () => {
    const { service } = make({ store: fakeStore(null) });
    await expect(service.extract(WS, 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('409s when the repo is not cloned', async () => {
    const { service, llm } = make({ store: fakeStore({ ...REPO, clonePath: null }) });
    await expect(service.extract(WS, REPO.id)).rejects.toBeInstanceOf(ConflictError);
    expect(llm.extract).not.toHaveBeenCalled();
  });

  it('409s when there is nothing to analyze', async () => {
    const { service, llm } = make({ files: {}, samples: [] });
    await expect(service.extract(WS, REPO.id)).rejects.toBeInstanceOf(ConflictError);
    expect(llm.extract).not.toHaveBeenCalled();
  });

  it('sends configs + ranked samples and stores only verified candidates', async () => {
    const store = fakeStore();
    const { service, requests } = make({
      store,
      drafts: [
        {
          rule: 'Redis access goes through src/lib/redis.ts',
          evidence_path: 'src/lib/redis.ts',
          evidence_snippet: 'export const redis = new Redis(config.redisUrl);',
          confidence: 0.85,
        },
        {
          rule: 'Invented rule',
          evidence_path: 'src/lib/redis.ts',
          evidence_snippet: 'export const cache = new Map();',
          confidence: 0.99,
        },
      ],
    });

    const result = await service.extract(WS, REPO.id);

    expect(result.sampled_files).toBe(2);
    expect(result.candidates.map((c) => c.rule)).toEqual([
      'Redis access goes through src/lib/redis.ts',
    ]);
    expect(store.replaceForRepo).toHaveBeenCalledWith(WS, REPO.id, [
      expect.objectContaining({ evidence_path: 'src/lib/redis.ts' }),
    ]);
    expect(requests[0]!.userMessage).toContain('### File: tsconfig.json');
    expect(requests[0]!.userMessage).toContain('### File: src/lib/redis.ts');
  });

  it('a re-scan with no verified candidates clears the list', async () => {
    const store = fakeStore();
    const { service } = make({ store, drafts: [] });
    const result = await service.extract(WS, REPO.id);
    expect(result.candidates).toEqual([]);
    expect(store.replaceForRepo).toHaveBeenCalledWith(WS, REPO.id, []);
  });
});

describe('ConventionsService.update', () => {
  it('404s when the convention does not exist in the workspace', async () => {
    const { service } = make({});
    await expect(service.update(WS, 'missing', { accepted: true })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('passes only the provided fields to the store', async () => {
    const store = fakeStore();
    (store.update as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      id: 'c1',
      rule: 'New text',
      evidence_path: 'a.ts',
      evidence_snippet: 'x',
      confidence: 0.5,
      accepted: false,
    });
    const { service } = make({ store });
    await service.update(WS, 'c1', { rule: 'New text' });
    expect(store.update).toHaveBeenCalledWith(WS, 'c1', { rule: 'New text' });
  });
});

describe('ConventionsService.remove', () => {
  it('discards a candidate and 404s when it is already gone', async () => {
    const store = fakeStore();
    const { service } = make({
      store,
      drafts: [
        {
          rule: 'Redis access goes through src/lib/redis.ts',
          evidence_path: 'src/lib/redis.ts',
          evidence_snippet: 'export const redis = new Redis(config.redisUrl);',
          confidence: 0.85,
        },
      ],
    });
    const id = (await service.extract(WS, REPO.id)).candidates[0]!.id;
    await service.remove(WS, id);
    expect(await service.list(WS, REPO.id)).toEqual([]);
    await expect(service.remove(WS, id)).rejects.toBeInstanceOf(NotFoundError);
  });
});
