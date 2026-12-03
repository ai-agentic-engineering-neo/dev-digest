/**
 * conventions helpers — pure unit tests (OA-T1: domain helpers need no mocks).
 */
import { describe, it, expect } from 'vitest';
import {
  applyBudget,
  classifyConventionPath,
  planConventionFiles,
  toIndexSummary,
} from '../src/modules/conventions/helpers.js';
import {
  MAX_CONVENTION_FILE_BYTES,
  MAX_CONVENTION_FILES,
  MAX_FILE_CHARS,
  MAX_TOTAL_CHARS,
} from '../src/modules/conventions/constants.js';

describe('classifyConventionPath', () => {
  it.each([
    ['CLAUDE.md', 'agent_instructions'],
    ['pkg/AGENTS.md', 'agent_instructions'],
    ['.github/copilot-instructions.md', 'agent_instructions'],
    ['.claude/skills/review/SKILL.md', 'skill'],
    ['CONTRIBUTING.md', 'contributing'],
    ['docs/CONTRIBUTING.rst', 'contributing'],
    ['.eslintrc.json', 'lint_config'],
    ['eslint.config.mjs', 'lint_config'],
    ['.editorconfig', 'lint_config'],
  ] as const)('%s → %s', (path, source) => {
    expect(classifyConventionPath(path)).toBe(source);
  });

  it.each([
    'src/index.ts',
    'a/b/CLAUDE.md', // `*` does not cross `/`
    'XCLAUDE.md', // anchored
    'claude.md', // case-sensitive like git
    '.claude/skills/SKILL.md', // needs the skill dir level
  ])('%s is not a convention file', (path) => {
    expect(classifyConventionPath(path)).toBeNull();
  });
});

describe('planConventionFiles', () => {
  it('orders by source priority then path, drops non-convention files and duplicates, omits oversized files', () => {
    const { toRead, omitted } = planConventionFiles([
      { path: '.editorconfig', bytes: 10 },
      { path: 'CONTRIBUTING.md', bytes: 10 },
      { path: '.claude/skills/s/SKILL.md', bytes: 10 },
      { path: 'CLAUDE.md', bytes: 10 },
      { path: 'CLAUDE.md', bytes: 10 },
      { path: 'AGENTS.md', bytes: MAX_CONVENTION_FILE_BYTES + 1 },
      { path: 'src/a.ts', bytes: 10 },
    ]);
    expect(toRead.map((f) => f.path)).toEqual([
      'CLAUDE.md',
      '.claude/skills/s/SKILL.md',
      'CONTRIBUTING.md',
      '.editorconfig',
    ]);
    expect(toRead.map((f) => f.source)).toEqual(['agent_instructions', 'skill', 'contributing', 'lint_config']);
    expect(omitted).toEqual(['AGENTS.md']);
  });

  it('reads at most MAX_CONVENTION_FILES; the rest are omitted, not dropped silently', () => {
    const listed = Array.from({ length: MAX_CONVENTION_FILES + 5 }, (_, i) => ({
      path: `docs/CONTRIBUTING-${String(i).padStart(2, '0')}.md`,
      bytes: 1,
    }));
    const { toRead, omitted } = planConventionFiles(listed);
    expect(toRead).toHaveLength(MAX_CONVENTION_FILES);
    expect(omitted).toHaveLength(5);
  });
});

describe('applyBudget', () => {
  const file = (path: string, len: number) => ({
    path,
    source: 'contributing' as const,
    bytes: len,
    content: 'x'.repeat(len),
  });

  it('cuts a file to MAX_FILE_CHARS and flags it truncated; short files are untouched', () => {
    const { files, omitted } = applyBudget([file('big.md', MAX_FILE_CHARS + 4_000), file('small.md', 10)]);
    expect(files[0]).toMatchObject({ path: 'big.md', truncated: true });
    expect(files[0]!.content).toHaveLength(MAX_FILE_CHARS);
    expect(files[1]).toMatchObject({ path: 'small.md', truncated: false });
    expect(omitted).toEqual([]);
  });

  it('never exceeds MAX_TOTAL_CHARS; files that do not fit are listed as omitted', () => {
    const { files, omitted } = applyBudget(Array.from({ length: 5 }, (_, i) => file(`f${i}.md`, MAX_FILE_CHARS)));
    const total = files.reduce((n, f) => n + f.content.length, 0);
    expect(total).toBeLessThanOrEqual(MAX_TOTAL_CHARS);
    expect(files.length + omitted.length).toBe(5);
    expect(omitted.length).toBeGreaterThan(0);
    expect(omitted).toContain('f4.md');
  });
});

describe('toIndexSummary', () => {
  it('a full index is not degraded and has no reason', () => {
    expect(toIndexSummary({ status: 'full' })).toEqual({ status: 'full', degraded: false, reason: null });
  });

  it('a non-full index is degraded; degradedReason wins over reason', () => {
    expect(toIndexSummary({ status: 'partial', degradedReason: 'budget', reason: 'other' })).toEqual({
      status: 'partial',
      degraded: true,
      reason: 'budget',
    });
  });
});
