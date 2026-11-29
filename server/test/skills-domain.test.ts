import { describe, expect, it } from 'vitest';
import {
  importKindOf,
  isBodyChange,
  nameFromFilename,
  parseSkillMarkdown,
  planArchive,
  preparePromptSkills,
  renderSkillBlock,
  selectPromptSkills,
  skillsLogLine,
  type ArchiveEntryInfo,
  type PromptSkillCandidate,
} from '../src/modules/skills/domain.js';
import { ValidationError } from '../src/platform/errors.js';

const entry = (path: string, extra: Partial<ArchiveEntryInfo> = {}): ArchiveEntryInfo => ({
  path,
  size: 10,
  directory: path.endsWith('/'),
  symlink: false,
  encrypted: false,
  ...extra,
});

describe('parseSkillMarkdown', () => {
  it('reads name, description and type from frontmatter and reports other keys', () => {
    const md = [
      '---',
      'name: flaky-test-patterns',
      'description: "Flag tests that depend on real time."',
      'type: Custom',
      'allowed-tools: Bash, Read',
      'metadata:',
      '  owner: qa',
      '---',
      '# Flaky tests',
      '',
      'Body text.',
    ].join('\n');
    const { draft, warnings } = parseSkillMarkdown(md, 'fallback');
    expect(draft).toEqual({
      name: 'flaky-test-patterns',
      description: 'Flag tests that depend on real time.',
      type: 'custom',
      body: '# Flaky tests\n\nBody text.',
    });
    expect(warnings.join(' ')).toContain('allowed-tools');
    expect(warnings.join(' ')).toContain('metadata');
  });

  it('supports block scalars in frontmatter', () => {
    const md = '---\nname: x\ndescription: >\n  When a PR adds tests,\n  check them.\n---\nbody';
    expect(parseSkillMarkdown(md, 'f').draft.description).toBe('When a PR adds tests, check them.');
  });

  it('without frontmatter takes the first heading and first paragraph, CRLF-safe', () => {
    const md = '# Mocking discipline\r\n\r\nDo not mock the unit under test.\r\nAssert behaviour.\r\n\r\n- rule';
    const { draft, warnings } = parseSkillMarkdown(md, 'file-name');
    expect(draft.name).toBe('Mocking discipline');
    expect(draft.description).toBe('Do not mock the unit under test. Assert behaviour.');
    expect(draft.type).toBe('custom');
    expect(warnings.some((w) => w.includes('No description'))).toBe(true);
  });

  it('falls back to the file name and warns on an unknown type and empty body', () => {
    const { draft, warnings } = parseSkillMarkdown('---\ntype: weird\n---\n', 'my-skill');
    expect(draft.name).toBe('my-skill');
    expect(draft.type).toBe('custom');
    expect(warnings.some((w) => w.includes('Unknown type'))).toBe(true);
    expect(warnings.some((w) => w.includes('empty'))).toBe(true);
  });

  it('clips an over-long name with a warning', () => {
    const { draft, warnings } = parseSkillMarkdown(`---\nname: ${'a'.repeat(120)}\n---\nbody`, 'f');
    expect(draft.name).toHaveLength(80);
    expect(warnings.some((w) => w.includes('name'))).toBe(true);
  });
});

describe('importKindOf / nameFromFilename', () => {
  it('accepts .md, .zip and .skill and rejects the rest', () => {
    expect(importKindOf('a.MD')).toBe('markdown');
    expect(importKindOf('a.zip')).toBe('zip');
    expect(importKindOf('a.skill')).toBe('zip');
    expect(() => importKindOf('a.tar.gz')).toThrow(ValidationError);
  });
  it('derives a name from the file name', () => {
    expect(nameFromFilename('dir/flaky-test-patterns.skill')).toBe('flaky-test-patterns');
  });
});

describe('planArchive', () => {
  it('finds SKILL.md inside one top-level folder, keeps references and skips the rest with reasons', () => {
    const plan = planArchive([
      entry('flaky/'),
      entry('flaky/SKILL.md'),
      entry('flaky/references/examples.md'),
      entry('flaky/scripts/check.sh'),
      entry('flaky/scripts/README.md'),
      entry('flaky/tool.py'),
      entry('flaky/assets/logo.png'),
      entry('__MACOSX/flaky/._SKILL.md'),
      entry('flaky/.DS_Store'),
      entry('../evil.md'),
      entry('flaky/link.md', { symlink: true }),
      entry('flaky/references/secret.md', { encrypted: true }),
    ]);
    expect(plan.core).toBe('flaky/SKILL.md');
    expect(plan.references).toEqual(['flaky/references/examples.md']);
    const reason = (p: string) => plan.files.find((f) => f.path === p)?.reason;
    expect(plan.files.find((f) => f.path === 'flaky/SKILL.md')?.status).toBe('core');
    expect(reason('flaky/scripts/check.sh')).toBe('executable');
    expect(reason('flaky/scripts/README.md')).toBe('executable');
    expect(reason('flaky/tool.py')).toBe('executable');
    expect(reason('flaky/assets/logo.png')).toBe('not_imported');
    expect(reason('__MACOSX/flaky/._SKILL.md')).toBe('system_file');
    expect(reason('flaky/.DS_Store')).toBe('system_file');
    expect(reason('../evil.md')).toBe('unsafe_path');
    expect(reason('flaky/link.md')).toBe('symlink');
    expect(reason('flaky/references/secret.md')).toBe('encrypted');
    expect(plan.files.some((f) => f.path === 'flaky/')).toBe(false);
    expect(plan.warnings.some((w) => w.includes('executable'))).toBe(true);
  });

  it('prefers the root SKILL.md and ignores deeper ones', () => {
    const plan = planArchive([entry('SKILL.md'), entry('a/SKILL.md'), entry('a/b/SKILL.md')]);
    expect(plan.core).toBe('SKILL.md');
    expect(plan.warnings.some((w) => w.includes('2 SKILL.md'))).toBe(true);
    expect(plan.files.find((f) => f.path === 'a/b/SKILL.md')?.reason).toBe('not_imported');
  });

  it('never picks an unsafe or symlinked SKILL.md as the core', () => {
    expect(planArchive([entry('/SKILL.md'), entry('x/SKILL.md', { symlink: true })]).core).toBeNull();
    expect(planArchive([entry('a\\SKILL.md')]).core).toBeNull();
  });

  it('rejects an encrypted SKILL.md', () => {
    expect(() => planArchive([entry('SKILL.md', { encrypted: true })])).toThrow(ValidationError);
  });
});

const cand = (over: Partial<PromptSkillCandidate>): PromptSkillCandidate => ({
  id: 'id',
  name: 'skill',
  description: 'When X, flag Y.',
  body: 'Body.',
  enabled: true,
  version: 1,
  order: 0,
  ...over,
});

describe('prompt skills', () => {
  it('renders name, description and body as one block', () => {
    expect(renderSkillBlock({ name: ' a ', description: 'When\n tests change,  check.', body: '\nRule.\n' })).toBe(
      '### a\n> When tests change, check.\n\nRule.',
    );
    expect(renderSkillBlock({ name: 'a', description: ' ', body: 'Rule.' })).toBe('### a\n\nRule.');
  });

  it('keeps only enabled skills, in link order', () => {
    const { included, excluded } = selectPromptSkills([
      cand({ id: 'c', order: 2 }),
      cand({ id: 'a', order: 0 }),
      cand({ id: 'b', order: 1, enabled: false }),
    ]);
    expect(included.map((s) => s.id)).toEqual(['a', 'c']);
    expect(excluded.map((s) => s.id)).toEqual(['b']);
  });

  it('prepares blocks, per-skill tokens and the log line', () => {
    const p = preparePromptSkills(
      [cand({ id: 'a', name: 'alpha', version: 3 }), cand({ id: 'b', name: 'beta', order: 1, enabled: false })],
      (t) => t.length,
    );
    expect(p.blocks).toHaveLength(1);
    expect(p.used).toEqual([{ id: 'a', name: 'alpha', version: 3, tokens: p.blocks[0]!.length }]);
    expect(p.skipped).toEqual([{ id: 'b', name: 'beta' }]);
    expect(skillsLogLine(p, 42)).toBe('Skills: 2 linked, 1 enabled → 42 tokens [alpha]');
  });
});

describe('isBodyChange', () => {
  it('only a different trimmed body counts', () => {
    expect(isBodyChange('a', undefined)).toBe(false);
    expect(isBodyChange('a', ' a \n')).toBe(false);
    expect(isBodyChange('a', 'b')).toBe(true);
  });
});
