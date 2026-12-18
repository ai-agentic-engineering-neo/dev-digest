import type { ChatMessage } from '@devdigest/shared';
import { INPUT_TOKEN_BUDGET, TOKEN_SAFETY_MARGIN } from '../constants.js';
import type { BriefFacts, ShedCounts } from '../types.js';
import { BRIEF_INJECTION_GUARD, BRIEF_SYSTEM_PROMPT, renderFactsMessage } from './prompt.js';

const KEEP_ISSUES = 2;
const KEEP_CALLERS_PER_SYMBOL = 1;
const KEEP_SYMBOLS = 5;
const KEEP_HUNKS_PER_FILE = 3;
const KEEP_WARNINGS = 10;
/** Shed order of the file roles (AC-11 step 6); core and wiring are never shed. */
const FILE_SHED_ROLES = ['boilerplate', 'docs', 'tests'] as const;

const emptyShed = (): ShedCounts => ({
  project_context: 0,
  description: 0,
  issues: 0,
  callers: 0,
  symbols: 0,
  files: 0,
  hunks: 0,
  findings: 0,
});

type Result =
  | { ok: true; facts: BriefFacts; messages: ChatMessage[]; estimated: number; shed: ShedCounts }
  | { ok: false; estimated: number; shed: ShedCounts };

/**
 * Counts system + guard + schema + user message and sheds whole items in the 8 AC-11 steps
 * until `ceil(count x 1.15) <= 8000`. Never sheds PR metadata, intent, scopes, core/wiring files
 * or CRITICAL findings. Deterministic: items are always shed from the end of their list.
 */
export function fitToBudget(input: {
  facts: BriefFacts;
  schemaJson: string;
  count: (text: string) => number;
}): Result {
  const system = `${BRIEF_SYSTEM_PROMPT}\n\n${BRIEF_INJECTION_GUARD}\n\nOUTPUT JSON SCHEMA\n${input.schemaJson}`;
  let facts: BriefFacts = { ...input.facts };
  const shed = emptyShed();

  const measure = () => {
    const user = renderFactsMessage(facts);
    return { user, estimated: Math.ceil(input.count(`${system}\n${user}`) * TOKEN_SAFETY_MARGIN) };
  };
  let cur = measure();
  const fits = () => cur.estimated <= INPUT_TOKEN_BUDGET;

  /** Removes one item at a time via `shedOne` (returns false when nothing sheddable is left). */
  const shedWhileOver = (shedOne: () => boolean) => {
    while (!fits() && shedOne()) cur = measure();
  };

  const steps: (() => void)[] = [
    // 1. project-context paths
    () =>
      shedWhileOver(() => {
        if (facts.docs.length === 0) return false;
        facts = { ...facts, docs: facts.docs.slice(0, -1) };
        shed.project_context++;
        return true;
      }),
    // 2. PR description excerpt (one whole item)
    () => {
      if (facts.description === null) return;
      facts = { ...facts, description: null };
      shed.description++;
      cur = measure();
    },
    // 3. linked issue titles beyond the first 2
    () =>
      shedWhileOver(() => {
        if (facts.issues.length <= KEEP_ISSUES) return false;
        facts = { ...facts, issues: facts.issues.slice(0, -1) };
        shed.issues++;
        return true;
      }),
    // 4. callers beyond the first 1 per symbol
    () =>
      shedWhileOver(() => {
        const seen = new Map<string, number>();
        let victim = -1;
        facts.callers.forEach((c, i) => {
          const n = (seen.get(c.symbolId) ?? 0) + 1;
          seen.set(c.symbolId, n);
          if (n > KEEP_CALLERS_PER_SYMBOL) victim = i;
        });
        if (victim < 0) return false;
        facts = { ...facts, callers: facts.callers.filter((_, i) => i !== victim) };
        shed.callers++;
        return true;
      }),
    // 5. symbols beyond the first 5, with their callers, endpoints and crons
    () =>
      shedWhileOver(() => {
        if (facts.symbols.length <= KEEP_SYMBOLS) return false;
        const gone = facts.symbols[facts.symbols.length - 1]!;
        facts = {
          ...facts,
          symbols: facts.symbols.slice(0, -1),
          callers: facts.callers.filter((c) => c.symbolId !== gone.id),
          // Endpoints and crons carry no symbol link in the facts: shed with the first dropped symbol.
          endpoints: [],
          crons: [],
        };
        shed.symbols++;
        return true;
      }),
    // 6. file facts: boilerplate, then docs, then tests; lowest churn first
    () =>
      shedWhileOver(() => {
        for (const role of FILE_SHED_ROLES) {
          let victim = -1;
          let churn = Infinity;
          facts.files.forEach((f, i) => {
            const c = f.additions + f.deletions;
            if (f.role === role && c <= churn) {
              churn = c;
              victim = i;
            }
          });
          if (victim < 0) continue;
          const gone = victim;
          const goneId = facts.files[gone]!.id;
          facts = {
            ...facts,
            files: facts.files.filter((_, i) => i !== gone),
            hunks: facts.hunks.filter((h) => `file:${h.fileIndex}` !== goneId),
          };
          shed.files++;
          return true;
        }
        return false;
      }),
    // 7. hunk ranges beyond the first 3 per file
    () =>
      shedWhileOver(() => {
        const seen = new Map<number, number>();
        let victim = -1;
        facts.hunks.forEach((h, i) => {
          const n = (seen.get(h.fileIndex) ?? 0) + 1;
          seen.set(h.fileIndex, n);
          if (n > KEEP_HUNKS_PER_FILE) victim = i;
        });
        if (victim < 0) return false;
        facts = { ...facts, hunks: facts.hunks.filter((_, i) => i !== victim) };
        shed.hunks++;
        return true;
      }),
    // 8. SUGGESTION findings, then WARNING findings beyond the first 10 (CRITICAL never)
    () =>
      shedWhileOver(() => {
        const lastOf = (pred: (s: string) => boolean) => {
          for (let i = facts.findings.length - 1; i >= 0; i--) if (pred(facts.findings[i]!.severity)) return i;
          return -1;
        };
        const isCritical = (s: string) => s === 'CRITICAL';
        const isWarning = (s: string) => s === 'WARNING';
        let victim = lastOf((s) => !isCritical(s) && !isWarning(s));
        if (victim < 0 && facts.findings.filter((f) => isWarning(f.severity)).length > KEEP_WARNINGS) {
          victim = lastOf(isWarning);
        }
        if (victim < 0) return false;
        facts = { ...facts, findings: facts.findings.filter((_, i) => i !== victim) };
        shed.findings++;
        return true;
      }),
  ];

  for (const step of steps) {
    if (fits()) break;
    step();
  }
  if (!fits()) return { ok: false, estimated: cur.estimated, shed };
  return {
    ok: true,
    facts,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: cur.user },
    ],
    estimated: cur.estimated,
    shed,
  };
}
