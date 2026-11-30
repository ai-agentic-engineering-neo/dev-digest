/**
 * SmartDiffService — hermetic application-layer test (OA-T1): in-memory fakes of
 * the two ports. No DB, no UnitOfWork, no LLM dependency exists on the service.
 */
import { describe, it, expect } from 'vitest';
import { SmartDiffResponse } from '@devdigest/shared';
import { NotFoundError } from '../src/platform/errors.js';
import { SmartDiffService } from '../src/modules/smart-diff/service.js';
import type { FindingAnchorReader, PrFilesReader } from '../src/modules/smart-diff/ports.js';
import type { FindingAnchor } from '../src/modules/smart-diff/types.js';

const WS = 'ws-1';

class FakePrs implements PrFilesReader {
  calls: string[] = [];
  async persistedDetail(ws: string, prId: string) {
    this.calls.push('prs');
    if (ws !== WS || prId !== 'pr-1') throw new NotFoundError('Pull request not found');
    return {
      detail: {
        files: [
          { path: 'src/a.ts', additions: 4, deletions: 1 },
          { path: 'pnpm-lock.yaml', additions: 50, deletions: 0 },
        ],
      },
    };
  }
}

class FakeFindings implements FindingAnchorReader {
  constructor(
    private anchors: FindingAnchor[],
    private calls: string[],
  ) {}
  async findingAnchorsForPull() {
    this.calls.push('findings');
    return this.anchors;
  }
}

describe('SmartDiffService.forPull', () => {
  it('groups the persisted files, attaches finding lines and returns a contract-valid body', async () => {
    const prs = new FakePrs();
    const svc = new SmartDiffService({
      prs,
      findings: new FakeFindings(
        [
          { file: 'src/a.ts', start_line: 9, dismissed: false },
          { file: 'src/a.ts', start_line: 2, dismissed: false },
          { file: 'src/a.ts', start_line: 3, dismissed: true },
        ],
        prs.calls,
      ),
    });
    const out = await svc.forPull(WS, 'pr-1');
    expect(SmartDiffResponse.parse(out)).toEqual(out);
    expect(out.groups[0]!.files[0]!.finding_lines).toEqual([2, 9]);
    expect(out.groups[4]!.files.map((f) => f.path)).toEqual(['pnpm-lock.yaml']);
    expect(out.split_suggestion.total_lines).toBe(55);
    // scope check on the PR happens before anything else is read
    expect(prs.calls).toEqual(['prs', 'findings']);
  });

  it('propagates NotFoundError from the PR facade without reading findings', async () => {
    const prs = new FakePrs();
    const svc = new SmartDiffService({ prs, findings: new FakeFindings([], prs.calls) });
    await expect(svc.forPull(WS, 'nope')).rejects.toBeInstanceOf(NotFoundError);
    await expect(svc.forPull('other-ws', 'pr-1')).rejects.toBeInstanceOf(NotFoundError);
    expect(prs.calls).not.toContain('findings');
  });
});
