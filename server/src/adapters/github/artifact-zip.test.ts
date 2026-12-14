import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { extractSingleFile } from './artifact-zip.js';

const zipOf = (files: Record<string, Uint8Array>) => zipSync(files);

describe('extractSingleFile', () => {
  it('returns the text of the named entry', () => {
    const zip = zipOf({ 'devdigest-result.json': strToU8('{"a":1}') });
    // The entry content is decoded as UTF-8.
    expect(extractSingleFile(zip, 'devdigest-result.json', 1024)).toEqual({
      status: 'ok',
      content: '{"a":1}',
    });
  });

  it('reports missing when the entry is not in the archive', () => {
    const zip = zipOf({ 'other.txt': strToU8('x') });
    // No entry of that name means "missing".
    expect(extractSingleFile(zip, 'devdigest-result.json', 1024)).toEqual({ status: 'missing' });
  });

  it('reports missing for bytes that are not a zip', () => {
    // Garbage input must not throw.
    expect(extractSingleFile(new Uint8Array([1, 2, 3]), 'a.json', 1024)).toEqual({
      status: 'missing',
    });
  });

  it('reports too_large from the declared size, before inflating', () => {
    const zip = zipOf({ 'a.json': strToU8('x'.repeat(2000)) });
    // The declared uncompressed size exceeds the cap.
    expect(extractSingleFile(zip, 'a.json', 100)).toEqual({ status: 'too_large' });
  });

  it('reports not_text for invalid UTF-8', () => {
    const zip = zipOf({ 'a.json': new Uint8Array([0xff, 0xfe, 0xfd]) });
    // Invalid UTF-8 is rejected rather than replaced.
    expect(extractSingleFile(zip, 'a.json', 100)).toEqual({ status: 'not_text' });
  });
});
