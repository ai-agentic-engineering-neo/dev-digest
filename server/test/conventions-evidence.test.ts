import { describe, it, expect } from 'vitest';
import {
  verifyConventionCandidates,
  type RawConventionCandidate,
} from '../src/modules/conventions/evidence.js';
import type { ConventionSample } from '../src/modules/conventions/samples.js';
import { MAX_RULE_LENGTH, MAX_SNIPPET_LINES } from '../src/modules/conventions/constants.js';

const FILE_PATH = 'src/foo.ts';
const FILE_CONTENT = [
  'export function foo(input: string): string {',
  '  if (!input) {',
  '    throw new Error("missing input");',
  '  }',
  '  return input.trim();',
  '}',
].join('\n');

function sample(overrides: Partial<ConventionSample> = {}): ConventionSample[] {
  return [{ path: FILE_PATH, content: FILE_CONTENT, ...overrides }];
}

function candidate(overrides: Partial<RawConventionCandidate> = {}): RawConventionCandidate {
  return {
    category: 'error-handling',
    rule: 'Validate input and throw a descriptive Error',
    evidence_path: FILE_PATH,
    evidence_snippet: '  if (!input) {\n    throw new Error("missing input");\n  }',
    confidence: 0.8,
    ...overrides,
  };
}

describe('verifyConventionCandidates', () => {
  it('keeps a candidate whose snippet exactly matches real lines', () => {
    const { verified, droppedCount } = verifyConventionCandidates([candidate()], sample());
    expect(droppedCount).toBe(0);
    expect(verified).toHaveLength(1);
    expect(verified[0]!.evidence_start_line).toBe(2);
    expect(verified[0]!.evidence_end_line).toBe(4);
    expect(verified[0]!.evidence_snippet).toBe(
      '  if (!input) {\n    throw new Error("missing input");\n  }',
    );
  });

  it('matches despite whitespace drift (indentation/trailing space) and uses the real lines', () => {
    const drifted = candidate({
      evidence_snippet: 'if (!input) {\nthrow new Error("missing input");   \n}',
    });
    const { verified, droppedCount } = verifyConventionCandidates([drifted], sample());
    expect(droppedCount).toBe(0);
    expect(verified).toHaveLength(1);
    // Replaced with the actual file content, not the model's drifted text.
    expect(verified[0]!.evidence_snippet).toBe(
      '  if (!input) {\n    throw new Error("missing input");\n  }',
    );
  });

  it('drops a trivially generic snippet of only `}` even though it matches real lines', () => {
    const generic = candidate({ evidence_snippet: '}' });
    const { verified, droppedCount } = verifyConventionCandidates([generic], sample());
    expect(verified).toHaveLength(0);
    expect(droppedCount).toBe(1);
  });

  it('keeps a two-line snippet of non-punctuation-only lines even if neither line alone hits the alnum threshold', () => {
    const twoLineSample = sample({ content: ['a b', 'c d'].join('\n') });
    const shortButSubstantive = candidate({ evidence_path: FILE_PATH, evidence_snippet: 'a b\nc d' });
    const { verified, droppedCount } = verifyConventionCandidates([shortButSubstantive], twoLineSample);
    expect(droppedCount).toBe(0);
    expect(verified).toHaveLength(1);
  });

  it('drops a fabricated snippet with no matching contiguous run', () => {
    const fabricated = candidate({ evidence_snippet: 'this line does not exist in the file' });
    const { verified, droppedCount } = verifyConventionCandidates([fabricated], sample());
    expect(verified).toHaveLength(0);
    expect(droppedCount).toBe(1);
  });

  it('drops a candidate whose evidence_path is not in the sampled set', () => {
    const outside = candidate({ evidence_path: 'src/not-sampled.ts' });
    const { verified, droppedCount } = verifyConventionCandidates([outside], sample());
    expect(verified).toHaveLength(0);
    expect(droppedCount).toBe(1);
  });

  it('drops an over-long snippet (more than MAX_SNIPPET_LINES lines)', () => {
    const longContent = Array.from({ length: MAX_SNIPPET_LINES + 5 }, (_, i) => `line ${i}`).join('\n');
    const longSample = sample({ content: longContent });
    const overLong = candidate({ evidence_snippet: longContent });
    const { verified, droppedCount } = verifyConventionCandidates([overLong], longSample);
    expect(verified).toHaveLength(0);
    expect(droppedCount).toBe(1);
  });

  it('dedupes duplicate rules (case/whitespace-insensitive), keeping the first', () => {
    const first = candidate({ rule: 'Validate input and throw a descriptive Error' });
    const dup = candidate({ rule: '  VALIDATE   input and throw a descriptive error  ' });
    const { verified, droppedCount } = verifyConventionCandidates([first, dup], sample());
    expect(verified).toHaveLength(1);
    expect(droppedCount).toBe(1);
    expect(verified[0]!.rule).toBe('Validate input and throw a descriptive Error');
  });

  it('clamps confidence outside [0, 1]', () => {
    const tooHigh = candidate({ confidence: 5 });
    const tooLow = candidate({ rule: 'another rule entirely', confidence: -3 });
    const { verified } = verifyConventionCandidates([tooHigh, tooLow], sample());
    expect(verified[0]!.confidence).toBe(1);
    expect(verified[1]!.confidence).toBe(0);
  });

  it('coerces an unknown category to "other" instead of dropping', () => {
    const unknownCategory = candidate({ category: 'totally-unknown-category' });
    const { verified, droppedCount } = verifyConventionCandidates([unknownCategory], sample());
    expect(droppedCount).toBe(0);
    expect(verified).toHaveLength(1);
    expect(verified[0]!.category).toBe('other');
  });

  it('keeps a recognised category as-is', () => {
    const { verified } = verifyConventionCandidates([candidate({ category: 'naming' })], sample());
    expect(verified[0]!.category).toBe('naming');
  });

  it('truncates an over-long rule to MAX_RULE_LENGTH and collapses it to a single line instead of dropping it', () => {
    const longRule = `Multi-line\nrule. ${'x'.repeat(MAX_RULE_LENGTH + 50)}`;
    const { verified, droppedCount } = verifyConventionCandidates([candidate({ rule: longRule })], sample());
    expect(droppedCount).toBe(0);
    expect(verified).toHaveLength(1);
    expect(verified[0]!.rule.length).toBe(MAX_RULE_LENGTH);
    expect(verified[0]!.rule).not.toContain('\n');
  });
});
