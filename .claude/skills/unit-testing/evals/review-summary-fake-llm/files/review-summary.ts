import type { LLMProvider } from './llm';

export type Severity = 'low' | 'medium' | 'high';

export interface Finding {
  file: string;
  line: number;
  severity: Severity;
  message: string;
}

export interface ReviewSummary {
  findings: Finding[];
  bySeverity: Record<Severity, number>;
  generatedAt: string;
}

const SEVERITIES: Severity[] = ['low', 'medium', 'high'];

export async function summarizeReview(diff: string, llm: LLMProvider): Promise<ReviewSummary> {
  if (!diff.trim()) {
    return { findings: [], bySeverity: { low: 0, medium: 0, high: 0 }, generatedAt: new Date().toISOString() };
  }
  const raw = await llm.complete(`Review this diff and answer with a JSON array of findings:\n${diff}`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('LLM returned invalid JSON');
  }
  if (!Array.isArray(parsed)) throw new Error('LLM output is not an array');
  const findings = parsed.filter(
    (f): f is Finding =>
      typeof f?.file === 'string' &&
      Number.isInteger(f?.line) &&
      SEVERITIES.includes(f?.severity) &&
      typeof f?.message === 'string',
  );
  const bySeverity = { low: 0, medium: 0, high: 0 };
  for (const f of findings) bySeverity[f.severity]++;
  return { findings, bySeverity, generatedAt: new Date().toISOString() };
}
