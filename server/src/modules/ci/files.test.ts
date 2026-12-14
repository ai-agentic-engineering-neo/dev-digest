import { describe, it, expect } from 'vitest';
import {
  buildCiFiles,
  renderMemoryJsonl,
  replaceWorkflow,
  uniqueSkillSlugs,
  withoutWorkflow,
} from './files.js';
import { renderWorkflow } from './workflow.js';
import { renderManifestYaml, buildManifest } from './manifest.js';

const base = (skills: { slug: string; body: string }[]) => {
  const manifestYaml = renderManifestYaml(
    buildManifest(
      {
        name: 'A',
        provider: 'openrouter',
        model: 'm',
        systemPrompt: 'p',
        strategy: 'auto',
        ciFailOn: 'critical',
      },
      skills.map((s) => s.slug),
    ),
  );
  return buildCiFiles({
    manifestSlug: 'a',
    manifestYaml,
    skills,
    memoryJsonl: '',
    runnerBundle: '// bundle',
    workflow: renderWorkflow({ triggers: ['opened'], postAs: 'github_review' }),
  });
};

describe('ci files', () => {
  it('lists the file kinds in order and marks only the workflow editable', () => {
    const files = base([{ slug: 's1', body: 'body' }]);
    // REQ-07 order.
    expect(files.map((f) => f.path)).toEqual([
      '.devdigest/agents/a.yaml',
      '.devdigest/skills/s1.md',
      '.devdigest/memory.jsonl',
      '.devdigest/runner/index.js',
      '.github/workflows/devdigest-review.yml',
    ]);
    // REQ-11.
    expect(files.filter((f) => f.editable).map((f) => f.path)).toEqual([
      '.github/workflows/devdigest-review.yml',
    ]);
  });

  it('emits no skill files for an agent without skills, and an empty memory file', () => {
    const files = base([]);
    // REQ-09 / REQ-10.
    expect(files.some((f) => f.path.startsWith('.devdigest/skills/'))).toBe(false);
    expect(files.find((f) => f.path === '.devdigest/memory.jsonl')?.contents).toBe('');
  });

  it('writes one JSON object per memory line', () => {
    const out = renderMemoryJsonl([
      { scope: 'global', kind: 'fact', content: 'a', repo: null },
      { scope: 'repo', kind: 'fact', content: 'b\nc', repo: 'o/r' },
    ]);
    // Two lines, newlines inside content stay escaped.
    expect(out.trim().split('\n').map((l) => JSON.parse(l).content)).toEqual(['a', 'b\nc']);
  });

  it('dedupes colliding skill slugs', () => {
    // Same name twice → -2 suffix.
    expect(
      uniqueSkillSlugs([
        { name: 'Gate', body: '1' },
        { name: 'gate', body: '2' },
      ]).map((s) => s.slug),
    ).toEqual(['gate', 'gate-2']);
  });

  it('replaces and removes the workflow', () => {
    const files = base([]);
    // Replacement keeps the path, changes contents.
    expect(
      replaceWorkflow(files, 'custom').find((f) => f.path.endsWith('devdigest-review.yml'))
        ?.contents,
    ).toBe('custom');
    // REQ-43: update commits everything except the workflow.
    expect(withoutWorkflow(files).some((f) => f.path.startsWith('.github/'))).toBe(false);
  });

  it('contains no secret-looking strings', () => {
    const all = base([{ slug: 's', body: 'x' }]).map((f) => f.contents).join('\n');
    // REQ-63.
    expect(all).not.toMatch(/sk-or-|ghp_|github_pat_/);
  });
});
