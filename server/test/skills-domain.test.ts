import { describe, it, expect } from 'vitest';
import { SKILL_BODY_MAX, SKILL_DESCRIPTION_MAX } from '@devdigest/shared';
import {
  nextSkillVersion,
  parseSkillMarkdown,
  pickSkillEntry,
  requiresVetting,
  toKebabCase,
} from '../src/modules/skills/domain.js';

describe('parseSkillMarkdown', () => {
  it('reads name/description/type from frontmatter (quoted and bare) and strips it from the body', () => {
    const md = [
      '---',
      'name: "flaky-tests"',
      "description: 'Flag tests that depend on real time.'",
      'type: custom',
      'author: someone',
      '---',
      '# Flaky tests',
      '',
      'Look for sleeps.',
    ].join('\n');
    const p = parseSkillMarkdown(md, 'flaky-tests.md');
    expect(p).toMatchObject({
      name: 'flaky-tests',
      description: 'Flag tests that depend on real time.',
      type: 'custom',
      body: '# Flaky tests\n\nLook for sleeps.',
    });
    expect(p.warnings).toEqual([]);
  });

  it('handles CRLF line endings and a BOM', () => {
    const md = '﻿---\r\nname: edge-cases\r\ntype: rubric\r\ndescription: Flag x\r\n---\r\nBody\r\n';
    const p = parseSkillMarkdown(md, 'x.md');
    expect(p).toMatchObject({ name: 'edge-cases', type: 'rubric', description: 'Flag x', body: 'Body' });
  });

  it('without frontmatter: name from the first # heading (kebab-cased), description from the first paragraph', () => {
    const md = '# Over Mocking!\n\nFlag tests that mock the unit\nunder test.\n\n## Criteria\n- one';
    const p = parseSkillMarkdown(md, 'whatever.md');
    expect(p.name).toBe('over-mocking');
    expect(p.description).toBe('Flag tests that mock the unit under test.');
    expect(p.type).toBe('custom');
    expect(p.body).toBe(md);
    expect(p.warnings.some((w) => w.includes('No type declared'))).toBe(true);
  });

  it('falls back to the filename, and to the parent dir for SKILL.md', () => {
    expect(parseSkillMarkdown('Just text.', 'My_Rules.md').name).toBe('my-rules');
    expect(parseSkillMarkdown('Just text.', 'pkg/uncovered-branches/SKILL.md').name).toBe(
      'uncovered-branches',
    );
  });

  it('defaults an unknown type to custom with a warning', () => {
    const p = parseSkillMarkdown('---\nname: abc\ntype: magic\ndescription: d\n---\nbody', 'a.md');
    expect(p.type).toBe('custom');
    expect(p.warnings).toContain('Unknown type "magic"; defaulted to "custom".');
  });

  it('accepts a type case-insensitively', () => {
    expect(parseSkillMarkdown('---\nname: abc\ntype: Security\n---\nbody', 'a.md').type).toBe('security');
  });

  it('normalises a frontmatter name to kebab-case and warns', () => {
    const p = parseSkillMarkdown('---\nname: Edge Cases\n---\nbody', 'a.md');
    expect(p.name).toBe('edge-cases');
    expect(p.warnings).toContain('Name "Edge Cases" was normalised to "edge-cases".');
  });

  it('uses a fallback name when nothing yields a valid one', () => {
    const p = parseSkillMarkdown('# ✨\n\nbody', '!.md');
    expect(p.name).toBe('imported-skill');
    expect(p.warnings.some((w) => w.startsWith('Could not derive a valid name'))).toBe(true);
  });

  it('truncates an over-long description with a warning', () => {
    const long = 'x'.repeat(SKILL_DESCRIPTION_MAX + 50);
    const p = parseSkillMarkdown(`---\nname: abc\ndescription: ${long}\n---\nbody`, 'a.md');
    expect(p.description.length).toBe(SKILL_DESCRIPTION_MAX);
    expect(p.description.endsWith('…')).toBe(true);
    expect(p.warnings.some((w) => w.includes('truncated'))).toBe(true);
  });

  it('warns when there is no description at all', () => {
    const p = parseSkillMarkdown('# Title only', 'a.md');
    expect(p.description).toBe('');
    expect(p.warnings.some((w) => w.includes('No description'))).toBe(true);
  });

  it('treats an unterminated frontmatter as body text', () => {
    const p = parseSkillMarkdown('---\nname: abc\nbody without close', 'abc.md');
    expect(p.body.startsWith('---')).toBe(true);
    expect(p.warnings.some((w) => w.includes('not closed'))).toBe(true);
  });

  it('rejects an empty body and a body over the limit (400)', () => {
    expect(() => parseSkillMarkdown('---\nname: abc\n---\n   \n', 'a.md')).toThrow(/body is empty/);
    try {
      parseSkillMarkdown('a'.repeat(SKILL_BODY_MAX + 1), 'a.md');
      expect.unreachable();
    } catch (err) {
      expect(err).toMatchObject({ statusCode: 400, code: 'skill_import_invalid' });
    }
  });
});

describe('skills domain rules', () => {
  it('toKebabCase', () => {
    expect(toKebabCase('  Ünïcode  Name__2 ')).toBe('unicode-name-2');
    expect(toKebabCase('a'.repeat(80))).toHaveLength(64);
  });

  it('only imported/community sources need vetting', () => {
    expect(requiresVetting('imported_file')).toBe(true);
    expect(requiresVetting('imported_url')).toBe(true);
    expect(requiresVetting('community')).toBe(true);
    expect(requiresVetting('manual')).toBe(false);
    expect(requiresVetting('extracted')).toBe(false);
  });

  it('bumps the version only when the body changes', () => {
    const existing = { version: 3, body: 'b' };
    expect(nextSkillVersion(existing, {})).toBeUndefined();
    expect(nextSkillVersion(existing, { body: 'b' })).toBeUndefined();
    expect(nextSkillVersion(existing, { body: 'c' })).toBe(4);
  });

  it('pickSkillEntry prefers the shallowest SKILL.md (case-insensitive), else the only .md', () => {
    expect(pickSkillEntry(['a/b/SKILL.md', 'a/skill.md', 'README.md'])).toBe('a/skill.md');
    expect(pickSkillEntry(['docs/only.md'])).toBe('docs/only.md');
    expect(() => pickSkillEntry([])).toThrow(/no markdown/);
    expect(() => pickSkillEntry(['a.md', 'b.md'])).toThrow(/no SKILL\.md/);
  });
});
