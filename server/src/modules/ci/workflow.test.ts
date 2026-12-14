import { describe, it, expect } from 'vitest';
import { renderWorkflow } from './workflow.js';

const wf = renderWorkflow({ triggers: ['reopened', 'opened'], postAs: 'pr_comment' });

describe('renderWorkflow', () => {
  it('triggers only on pull_request with the selected types in fixed order', () => {
    // REQ-17: never pull_request_target; types follow opened, synchronize, reopened order.
    expect(wf).not.toContain('pull_request_target');
    expect(wf).toContain('types: [opened, reopened]');
  });

  it('limits permissions to two read/write lines', () => {
    // REQ-18: exactly contents:read and pull-requests:write.
    const block = wf.split('permissions:\n')[1]!.split('jobs:')[0]!;
    expect(block.trimEnd().split('\n')).toEqual(['  contents: read', '  pull-requests: write']);
  });

  it('pins every action to a 40-char SHA with a version comment', () => {
    const uses = wf.split('\n').filter((l) => l.includes('uses:'));
    // REQ-19: three actions, each pinned.
    expect(uses).toHaveLength(3);
    for (const line of uses) {
      // Each line is SHA + trailing version comment.
      expect(line).toMatch(/@[0-9a-f]{40} # v\d/);
    }
  });

  it('passes the key only as a secrets reference and keeps expressions out of run:', () => {
    // REQ-20: the reference is present.
    expect(wf).toContain('OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}');
    const runLines = wf.split('\n').filter((l) => l.trim().startsWith('run:'));
    // REQ-21: no expression in any run line.
    expect(runLines.every((l) => !l.includes('${{'))).toBe(true);
    expect(wf).not.toContain('github.head_ref');
  });

  it('skips fork PRs with the job condition', () => {
    // REQ-22: head repo must equal the base repo.
    expect(wf).toContain(
      'if: github.event.pull_request.head.repo.full_name == github.repository',
    );
  });

  it('uploads only the result artifact, always, tolerating absence', () => {
    // REQ-23.
    expect(wf).toContain('if: always()');
    expect(wf).toContain('name: devdigest-result');
    expect(wf).toContain('path: devdigest-result.json');
    expect(wf).toContain('if-no-files-found: ignore');
  });

  it('sets up Node 22, no persisted credentials, and runs the bundle', () => {
    // REQ-24.
    expect(wf).toContain("node-version: '22'");
    expect(wf).toContain('persist-credentials: false');
    expect(wf).toContain('run: node .devdigest/runner/index.js');
  });

  it('writes the post mode literally into env', () => {
    // The enum value is the only caller-controlled text.
    expect(wf).toContain('DEVDIGEST_POST_AS: pr_comment');
  });
});
