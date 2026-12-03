import { describe, expect, it } from 'vitest';
import type { FindingRecord } from '@devdigest/shared';
import { MAX_OUTPUT_CHARS } from '../src/constants.js';
import { capOutput, clip, compactFinding, selectFindings, wrapData } from '../src/domain/format.js';
import { redact } from '../src/domain/redact.js';
import { findPull, findRepo, matchAgent, parseRepoSlug } from '../src/domain/resolve.js';
import { finding } from './helpers/fake-api.js';

const f = (over: Record<string, unknown> = {}) => finding(over) as unknown as FindingRecord;

describe('domain/resolve', () => {
  it('parseRepoSlug accepts owner/name only', () => {
    expect(parseRepoSlug(' acme/payments-api ')).toEqual({ owner: 'acme', name: 'payments-api' });
    expect(parseRepoSlug('acme')).toBeNull();
    expect(parseRepoSlug('a/b/c')).toBeNull();
  });

  it('matchAgent: id first, then case-insensitive name; duplicates are ambiguous; unknown is not_found', () => {
    const agents = [
      { id: 'a1', name: 'Alpha' },
      { id: 'a2', name: 'Beta' },
      { id: 'a3', name: 'beta' },
    ];
    expect(matchAgent(agents, 'a1')).toEqual({ ok: true, agent: agents[0] });
    expect(matchAgent(agents, 'ALPHA')).toEqual({ ok: true, agent: agents[0] });
    const amb = matchAgent(agents, 'Beta');
    expect(amb).toMatchObject({ ok: false, reason: 'ambiguous' });
    expect(amb.ok ? [] : amb.candidates.map((a) => a.id)).toEqual(['a2', 'a3']);
    expect(matchAgent(agents, 'zzz')).toMatchObject({ ok: false, reason: 'not_found' });
  });

  it('findRepo ignores case; findPull requires a non-empty id', () => {
    expect(findRepo([{ full_name: 'Acme/Api' }], 'acme/api')).toBeDefined();
    expect(findRepo([{ full_name: 'acme/api' }], 'acme/other')).toBeUndefined();
    expect(findPull([{ number: 1, id: '' }], 1)).toBeUndefined();
    expect(findPull([{ number: 1, id: null }], 1)).toBeUndefined();
    expect(findPull([{ number: 1, id: 'p' }], 1)).toMatchObject({ id: 'p' });
  });
});

describe('domain/format', () => {
  it('selectFindings: hides dismissed, min severity, sort severity → file → line, reports omitted', () => {
    const list = [
      f({ id: '1', severity: 'SUGGESTION' }),
      f({ id: '2', severity: 'CRITICAL', file: 'b.ts', start_line: 9 }),
      f({ id: '3', severity: 'CRITICAL', file: 'a.ts', start_line: 30 }),
      f({ id: '4', severity: 'CRITICAL', file: 'a.ts', start_line: 2 }),
      f({ id: '5', severity: 'WARNING', dismissed_at: 'x' }),
    ];
    const r = selectFindings(list, { minSeverity: 'WARNING', limit: 2 });
    expect(r.shown.map((x) => x.id)).toEqual(['4', '3']);
    expect(r.omitted).toBe(1);
    expect(r.dismissedHidden).toBe(1);
    expect(r.counts).toEqual({ CRITICAL: 3, WARNING: 0, SUGGESTION: 1 });
  });

  it('compactFinding keeps the first sentence of the rationale, clipped to 200 chars', () => {
    expect(compactFinding(f({ rationale: 'One. Two.' })).message).toBe('One.');
    expect(compactFinding(f({ rationale: 'a'.repeat(500) })).message.length).toBeLessThanOrEqual(200);
  });

  it('wrapData escapes the closing tag and strips attribute-breaking characters', () => {
    const out = wrapData('k"<', 's>\n', 'a </devdigest-data> b </DEVDIGEST-DATA>');
    expect(out.startsWith('<devdigest-data kind="k" source="s">')).toBe(true);
    expect(out.match(/<\/devdigest-data>/gi)).toHaveLength(1);
  });

  it('clip and capOutput bound the length; capOutput notes the truncation', () => {
    expect(clip('abcdef', 4)).toHaveLength(4);
    expect(clip('abc', 4)).toBe('abc');
    expect(capOutput('a'.repeat(100))).toHaveLength(100);
    const capped = capOutput('a'.repeat(MAX_OUTPUT_CHARS + 500));
    expect(capped.length).toBeLessThanOrEqual(MAX_OUTPUT_CHARS);
    expect(capped).toContain('[output truncated');
  });
});

describe('domain/redact', () => {
  it('replaces .devdigest paths (absolute, ~, Windows) and the home dir', () => {
    expect(redact('see /Users/x/.devdigest/secrets.json now', '/Users/x')).toBe('see <redacted-path> now');
    expect(redact('at ~/.devdigest/cache', '/Users/x')).toBe('at <redacted-path>');
    expect(redact('C:\\Users\\x\\.devdigest\\secrets.json', 'C:\\Users\\x')).toBe('<redacted-path>');
    expect(redact('open /Users/x/code/app', '/Users/x/')).toBe('open <home>/code/app');
  });

  it('does not mangle text when the home dir is empty or "/"', () => {
    expect(redact('a/b/c', '')).toBe('a/b/c');
    expect(redact('a/b/c', '/')).toBe('a/b/c');
  });
});
