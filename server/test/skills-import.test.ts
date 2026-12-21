import { describe, it, expect } from 'vitest';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { parseSkillImport } from '../src/modules/skills/import-parser.js';
import { splitFrontMatter } from '../src/modules/skills/helpers.js';
import { BadRequestError } from '../src/platform/errors.js';

/**
 * Skill import: the pure parser behind POST /skills/import/preview. Covers
 * front matter (incl. a `---js` block that must never run), how an archive's
 * skill file is chosen, what is skipped, and the size / entry limits.
 */

function encodeText(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

function encodeZip(files: Zippable): string {
  return Buffer.from(zipSync(files)).toString('base64');
}

function expectBadRequest(action: () => unknown, message: RegExp): void {
  let caught: unknown;

  try {
    action();
  } catch (error) {
    caught = error;
  }

  expect(caught).toBeInstanceOf(BadRequestError);
  expect((caught as BadRequestError).statusCode).toBe(400);
  expect((caught as BadRequestError).message).toMatch(message);
}

const SKILL_MARKDOWN = [
  '---',
  'name: edge-cases',
  'description: "Use when a test covers only the happy path. Flag missing edge cases."',
  "type: 'rubric'",
  'license: MIT',
  '---',
  '',
  '# Edge cases',
  '',
  'Check empty input, null and boundary values.',
].join('\n');

describe('skill import: markdown', () => {
  it('reads name, description and type from front matter and keeps the rest as the body', () => {
    const preview = parseSkillImport({ filename: 'edge-cases.md', content_base64: encodeText(SKILL_MARKDOWN) });

    expect(preview.name).toBe('edge-cases');
    expect(preview.description).toBe('Use when a test covers only the happy path. Flag missing edge cases.');
    expect(preview.type).toBe('rubric');
    expect(preview.body).toBe('# Edge cases\n\nCheck empty input, null and boundary values.');
    expect(preview.skipped_files).toEqual([]);
    expect(preview.warnings.join(' ')).toMatch(/Unknown front matter keys were ignored: license/);
  });

  it('falls back to the first heading, then the filename, and warns about a missing description', () => {
    const withHeading = parseSkillImport({
      filename: 'notes.md',
      content_base64: encodeText('Intro\n\n# Flaky tests\n\nLook for sleeps.'),
    });
    const withoutHeading = parseSkillImport({
      filename: 'over-mocking.markdown',
      content_base64: encodeText('Mock only the boundaries.'),
    });

    expect(withHeading.name).toBe('Flaky tests');
    expect(withoutHeading.name).toBe('over-mocking');
    expect(withoutHeading.description).toBe('');
    expect(withoutHeading.type).toBe('custom');
    expect(withoutHeading.warnings.join(' ')).toMatch(/No description found/);
  });

  it('replaces an unknown type with custom and warns', () => {
    const preview = parseSkillImport({
      filename: 'a.md',
      content_base64: encodeText('---\ntype: magic\n---\nBody'),
    });

    expect(preview.type).toBe('custom');
    expect(preview.warnings.join(' ')).toMatch(/Unknown type "magic"/);
  });

  it('never evaluates a ---js front matter block and drops it from the body', () => {
    const marker = '__skill_import_test_marker__';
    const text = [
      '---js',
      `globalThis.${marker} = true; module.exports = { name: "pwned" }`,
      '---',
      'Body text.',
    ].join('\n');

    const preview = parseSkillImport({ filename: 'evil.md', content_base64: encodeText(text) });

    expect((globalThis as Record<string, unknown>)[marker]).toBeUndefined();
    expect(preview.name).toBe('evil');
    expect(preview.body).toBe('Body text.');
    expect(preview.warnings.join(' ')).toMatch(/marked as "js" was ignored and not evaluated/);
  });

  it('only splits a leading front matter block (CRLF line endings too)', () => {
    const split = splitFrontMatter('---\r\nname: x\r\n---\r\nBody');
    const notLeading = splitFrontMatter('Intro\n---\nname: x\n---\n');

    expect(split.fields).toEqual({ name: 'x' });
    expect(split.body).toBe('Body');
    expect(notLeading.fields).toEqual({});
  });

  it('truncates an over-long name with a warning', () => {
    const preview = parseSkillImport({
      filename: 'a.md',
      content_base64: encodeText(`---\nname: ${'n'.repeat(150)}\n---\nBody`),
    });

    expect(preview.name).toHaveLength(100);
    expect(preview.warnings.join(' ')).toMatch(/Name was longer than 100/);
  });

  it('refuses an empty body', () => {
    expectBadRequest(() => {
      return parseSkillImport({ filename: 'a.md', content_base64: encodeText('---\nname: x\n---\n   \n') });
    }, /no body/);
  });

  it('refuses invalid UTF-8', () => {
    const invalid = Buffer.from([0x23, 0x20, 0xff, 0xfe, 0x41]).toString('base64');

    expectBadRequest(() => {
      return parseSkillImport({ filename: 'a.md', content_base64: invalid });
    }, /not valid UTF-8/);
  });

  it('refuses other file types', () => {
    expectBadRequest(() => {
      return parseSkillImport({ filename: 'install.sh', content_base64: encodeText('echo hi') });
    }, /Only \.md or \.zip/);
  });

  it('refuses a file over 1 MB and content that is not base64', () => {
    const tooLarge = Buffer.alloc(1_048_577, 0x61).toString('base64');

    expectBadRequest(() => {
      return parseSkillImport({ filename: 'a.md', content_base64: tooLarge });
    }, /larger than 1 MB/);
    expectBadRequest(() => {
      return parseSkillImport({ filename: 'a.md', content_base64: 'not*base64!' });
    }, /not valid base64/);
  });
});

describe('skill import: zip', () => {
  it('picks SKILL.md at the root and lists every other file as skipped', () => {
    const preview = parseSkillImport({
      filename: 'bundle.zip',
      content_base64: encodeZip({
        'SKILL.md': strToU8('---\ndescription: Use when reviewing tests.\n---\nCheck branches.'),
        'scripts/run.sh': strToU8('rm -rf /'),
        'README.md': strToU8('# Readme'),
      }),
    });

    expect(preview.name).toBe('bundle');
    expect(preview.body).toBe('Check branches.');
    expect(preview.skipped_files.sort()).toEqual(['README.md', 'scripts/run.sh']);
  });

  it('picks SKILL.md inside a single top-level folder and names the skill after the folder', () => {
    const preview = parseSkillImport({
      filename: 'download.zip',
      content_base64: encodeZip({
        'flaky-tests/skill.md': strToU8('Avoid sleeps and real clocks.'),
        'flaky-tests/references/extra.md': strToU8('More.'),
        'flaky-tests/helper.py': strToU8('import os'),
      }),
    });

    expect(preview.name).toBe('flaky-tests');
    expect(preview.body).toBe('Avoid sleeps and real clocks.');
    expect(preview.skipped_files.sort()).toEqual([
      'flaky-tests/helper.py',
      'flaky-tests/references/extra.md',
    ]);
  });

  it('falls back to the only .md file and ignores macOS metadata entries', () => {
    const preview = parseSkillImport({
      filename: 'x.zip',
      content_base64: encodeZip({
        'docs/over-mocking.md': strToU8('Mock only the boundaries.'),
        '__MACOSX/docs/._over-mocking.md': strToU8('meta'),
        'run.js': strToU8('process.exit(1)'),
      }),
    });

    expect(preview.name).toBe('over-mocking');
    expect(preview.skipped_files.sort()).toEqual(['__MACOSX/docs/._over-mocking.md', 'run.js']);
  });

  it('refuses several .md files without a SKILL.md', () => {
    expectBadRequest(() => {
      return parseSkillImport({
        filename: 'x.zip',
        content_base64: encodeZip({ 'a.md': strToU8('A'), 'b.md': strToU8('B') }),
      });
    }, /several \.md files and no SKILL\.md/);
  });

  it('refuses an archive without any markdown file', () => {
    expectBadRequest(() => {
      return parseSkillImport({ filename: 'x.zip', content_base64: encodeZip({ 'a.sh': strToU8('echo') }) });
    }, /no markdown file/);
  });

  it('refuses an archive with more than 200 entries before inflating anything', () => {
    const files: Zippable = {};
    for (let index = 0; index < 201; index += 1) {
      files[`file-${index}.txt`] = strToU8('x');
    }
    files['SKILL.md'] = strToU8('Body');

    expectBadRequest(() => {
      return parseSkillImport({ filename: 'x.zip', content_base64: encodeZip(files) });
    }, /more than 200 entries/);
  });

  it('refuses a zip bomb by its declared uncompressed size', () => {
    const bomb = encodeZip({
      'SKILL.md': strToU8('Body'),
      'padding.bin': [new Uint8Array(6 * 1_048_576), { level: 9 }],
    });

    expect(Buffer.from(bomb, 'base64').byteLength).toBeLessThan(100_000);
    expectBadRequest(() => {
      return parseSkillImport({ filename: 'x.zip', content_base64: bomb });
    }, /unpacks to more than 5 MB/);
  });

  it('refuses bytes that are not a zip archive', () => {
    expectBadRequest(() => {
      return parseSkillImport({ filename: 'x.zip', content_base64: encodeText('just text') });
    }, /could not be read/);
  });
});

describe('skill import: headings and front matter on crafted input', () => {
  function previewMarkdown(text: string) {
    return parseSkillImport({ filename: 'fallback.md', content_base64: encodeText(text) });
  }

  function measureMilliseconds(action: () => unknown): number {
    const startedAt = performance.now();
    action();

    return performance.now() - startedAt;
  }

  it('reads a heading like before: trailing #, CRLF and only level 1', () => {
    expect(previewMarkdown('# Flaky tests ##  \n\nBody').name).toBe('Flaky tests');
    expect(previewMarkdown('# Flaky tests\r\n\r\nBody').name).toBe('Flaky tests');
    expect(previewMarkdown('## Section\n\nBody').name).toBe('fallback');
    expect(previewMarkdown('#NoSpace\n\nBody').name).toBe('fallback');
    expect(previewMarkdown('# ###\n\n# Real title\n\nBody').name).toBe('Real title');
  });

  it('reads a front matter value that ends with CRLF', () => {
    const preview = previewMarkdown('---\ndescription: Flag sleeps.\r\n---\nBody');

    expect(preview.description).toBe('Flag sleeps.');
  });

  it('parses a near-limit heading line of spaces quickly (no regex backtracking)', () => {
    const craftedHeading = `# a${' '.repeat(49_000)}b`;

    const elapsed = measureMilliseconds(() => {
      return previewMarkdown(craftedHeading);
    });

    expect(elapsed).toBeLessThan(500);
  });

  it('parses a long front matter line quickly (no regex backtracking)', () => {
    // `.` doesn't match U+2028, so a `(.*)$` pattern fails there and retries for every space.
    const craftedFrontMatter = `---\nname:${' '.repeat(50_000)}x\u2028y\n---\nBody`;

    const elapsed = measureMilliseconds(() => {
      return previewMarkdown(craftedFrontMatter);
    });

    expect(elapsed).toBeLessThan(500);
  });
});
