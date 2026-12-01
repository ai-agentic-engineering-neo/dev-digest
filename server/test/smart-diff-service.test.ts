import { describe, expect, it } from 'vitest';
import { SmartDiffService } from '../src/modules/smart-diff/service.js';
import type { SmartDiffRepository } from '../src/modules/smart-diff/ports.js';
import type { FindingLocationRow, SmartDiffInputFile } from '../src/modules/smart-diff/domain.js';

/** In-memory PR `pr1` in workspace `ws1`; records which queries ran. */
class FakeSmartDiffRepository implements SmartDiffRepository {
  calls: string[] = [];
  constructor(
    private readonly files: SmartDiffInputFile[],
    private readonly rows: FindingLocationRow[],
  ) {}
  async findPull(workspaceId: string, prId: string) {
    this.calls.push('findPull');
    return workspaceId === 'ws1' && prId === 'pr1' ? { id: 'pr1' } : null;
  }
  async listFiles() {
    this.calls.push('listFiles');
    return this.files;
  }
  async listFindingRows() {
    this.calls.push('listFindingRows');
    return this.rows;
  }
}

const at = (iso: string) => new Date(iso);

describe('SmartDiffService', () => {
  it('404s for a PR outside the workspace and reads nothing else', async () => {
    const repo = new FakeSmartDiffRepository([], []);
    const service = new SmartDiffService({ repo });
    await expect(service.get('ws2', 'pr1')).rejects.toMatchObject({ statusCode: 404, code: 'not_found' });
    expect(repo.calls).toEqual(['findPull']);
  });

  it('groups the files and applies Rule L to the finding rows', async () => {
    const repo = new FakeSmartDiffRepository(
      [
        { path: 'pnpm-lock.yaml', additions: 100, deletions: 50 },
        { path: 'src/a.ts', additions: 10, deletions: 2 },
      ],
      [
        { reviewId: 'old', agentId: 'ag', reviewCreatedAt: at('2026-12-01T09:00:00Z'), file: 'src/a.ts', startLine: 3, dismissed: false },
        { reviewId: 'new', agentId: 'ag', reviewCreatedAt: at('2026-12-01T10:00:00Z'), file: 'src/a.ts', startLine: 8, dismissed: false },
        { reviewId: 'new', agentId: 'ag', reviewCreatedAt: at('2026-12-01T10:00:00Z'), file: 'src/a.ts', startLine: 9, dismissed: true },
      ],
    );
    const diff = await new SmartDiffService({ repo }).get('ws1', 'pr1');
    expect(diff).toEqual({
      groups: [
        { role: 'core', files: [{ path: 'src/a.ts', additions: 10, deletions: 2, finding_lines: [8] }] },
        { role: 'boilerplate', files: [{ path: 'pnpm-lock.yaml', additions: 100, deletions: 50, finding_lines: [] }] },
      ],
      split_suggestion: { too_big: false, total_lines: 162, proposed_splits: [] },
    });
  });
});
