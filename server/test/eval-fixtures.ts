import type { EvalRunStore } from '../src/modules/eval/ports.js';
import type { FinishRecord, FrozenRun, ResultRecord } from '../src/modules/eval/types.js';

export const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;

export const FINDING = {
  id: 'f1',
  severity: 'CRITICAL',
  category: 'security',
  title: 'Hardcoded key',
  file: 'src/config.ts',
  start_line: 11,
  end_line: 11,
  rationale: 'r',
  confidence: 0.9,
  kind: 'finding',
};
export const REVIEW = { verdict: 'request_changes', summary: 's', score: 50, findings: [FINDING] };

export class FakeStore implements EvalRunStore {
  results: ResultRecord[] = [];
  progress = 0;
  finished: FinishRecord | undefined;
  cancelled = false;
  cancelAfterResults: number | undefined;
  constructor(public run: FrozenRun) {}
  async getRun() {
    return this.run;
  }
  async isCancelled() {
    if (this.cancelAfterResults !== undefined && this.results.length >= this.cancelAfterResults) return true;
    return this.cancelled;
  }
  async saveResult(_id: string, r: ResultRecord) {
    this.results.push(r);
  }
  async setProgress(_id: string, n: number) {
    this.progress = n;
  }
  async finish(_id: string, rec: FinishRecord) {
    this.finished = rec;
  }
}

export function makeRun(over: Partial<FrozenRun> = {}, caseCount = 2): FrozenRun {
  return {
    id: 'run-1',
    status: 'running',
    provider: 'openai',
    model: 'gpt-4.1',
    strategy: 'single-pass',
    trials: 1,
    snapshot: {
      system_prompt: 'FROZEN SYSTEM PROMPT',
      skills: [{ id: 's1', name: 'sk', description: 'sd', version: 3, body: 'FROZEN SKILL BODY' }],
      cases: Array.from({ length: caseCount }, (_, i) => ({
        case_id: `c${i + 1}`,
        name: `case-${i + 1}`,
        input_diff: DIFF,
        pr_meta: { title: `PR title ${i + 1}`, description: 'PR description text' },
        expectations: [{ kind: 'must_find' as const, file: 'src/config.ts', start_line: 11, end_line: 11 }],
      })),
    },
    ...over,
  };
}

