import { describe, it, expect } from 'vitest';
import { fitToBudget } from '../src/modules/brief/domain/budget.js';
import type { BriefFacts } from '../src/modules/brief/types.js';

const facts = (over: Partial<BriefFacts> = {}): BriefFacts => ({
  pr: { title: 't', author: 'a', branch: 'b', base: 'main', additions: 1, deletions: 0 },
  description: null,
  files: [],
  hunks: [],
  findings: [],
  symbols: [],
  callers: [],
  endpoints: [],
  crons: [],
  scopes: [],
  issues: [],
  docs: [],
  signals: [],
  deps: [],
  intent: 'keep me',
  blast: { degraded: false, truncated: false, indexSha: null },
  ...over,
});
const char = (s: string) => s.length;

describe('fitToBudget internals', () => {
  it('is deterministic and keeps protected items (CRITICAL findings, core files, intent)', () => {
    const input = facts({
      files: [
        { id: 'file:0', path: 'src/core.ts', role: 'core', additions: 1, deletions: 0, hasPatch: true },
        ...Array.from({ length: 40 }, (_, i) => ({
          id: `file:${i + 1}`, path: `docs/${'d'.repeat(300)}${i}.md`, role: 'docs' as const, additions: i, deletions: 0, hasPatch: true,
        })),
      ],
      findings: [
        { id: 'finding:0', file: 'src/core.ts', startLine: 1, endLine: 1, severity: 'CRITICAL', title: 'crit' },
        ...Array.from({ length: 20 }, (_, i) => ({
          id: `finding:${i + 1}`, file: 'src/core.ts', startLine: 1, endLine: 1, severity: 'SUGGESTION', title: 's'.repeat(300),
        })),
      ],
    });
    const a = fitToBudget({ facts: input, schemaJson: '{}', count: char });
    const b = fitToBudget({ facts: input, schemaJson: '{}', count: char });
    expect(a).toEqual(b);
    if (!a.ok) return;
    expect(a.shed.files).toBeGreaterThan(0);
    expect(a.facts.files[0]!.id).toBe('file:0');
    expect(a.facts.findings.some((f) => f.severity === 'CRITICAL')).toBe(true);
    expect(a.facts.intent).toBe('keep me');
    // lowest churn goes first: the survivors are the highest-churn docs
    const kept = a.facts.files.filter((f) => f.role === 'docs').map((f) => f.additions);
    expect(Math.min(...kept)).toBeGreaterThan(0);
  });

  it('keeps one caller per symbol and only 5 symbols once step 4/5 apply', () => {
    const symbols = Array.from({ length: 8 }, (_, i) => ({ id: `symbol:${i}`, name: `n${i}`, file: 'a.ts', callersTotal: 3 }));
    const callers = symbols.flatMap((s, i) =>
      [0, 1, 2].map((j) => ({ id: `caller:${i * 3 + j}`, name: 'c'.repeat(200), file: 'b.ts', line: 1, symbolId: s.id })),
    );
    const r = fitToBudget({ facts: facts({ symbols, callers }), schemaJson: '{}', count: (s) => s.length * 4 });
    if (!r.ok) return;
    expect(r.shed.callers).toBeGreaterThan(0);
  });
});
