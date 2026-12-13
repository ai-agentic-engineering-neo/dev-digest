import type { EvalMetrics } from '@devdigest/shared';
import { buildApp } from './app.js';
import { loadConfig } from './platform/config.js';
import { NotConfiguredError } from './platform/errors.js';
import {
  SENSITIVITY_AGENT_NAME,
  SENSITIVITY_BAD_PROMPT,
  SENSITIVITY_CHANGED_SUFFIX,
  SENSITIVITY_FALLBACK_MODEL,
} from './modules/eval/constants.js';
import { checkSensitivity } from './modules/eval/domain.js';

/**
 * `pnpm eval:sensitivity` — runs the Security Reviewer's active eval cases three
 * times on a real OpenRouter model (baseline, a modest change, a deliberately bad
 * prompt) and checks that the metrics move. It spends real tokens, so it is never
 * part of `verify:l06`, the tests or CI.
 */

const NO_KEY = 'No OpenRouter key — add one in Settings → API keys';

const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toFixed(1)}%`);

async function main(): Promise<void> {
  const app = await buildApp({ config: loadConfig() });
  try {
    // Resolved before any run: no key means no LLM call at all.
    try {
      await app.container.llm('openrouter');
    } catch (err) {
      if (!(err instanceof NotConfiguredError)) throw err;
      console.error(NO_KEY);
      process.exitCode = 1;
      return;
    }

    const workspaceId = (await app.container.auth.currentWorkspace(undefined)).id;
    const agents = await app.container.agentsRepo.list(workspaceId);
    const agent = agents.find((a) => a.name === SENSITIVITY_AGENT_NAME);
    if (!agent) throw new Error(`No agent named "${SENSITIVITY_AGENT_NAME}" — run pnpm db:seed.`);

    const model = agent.provider === 'openrouter' ? agent.model : SENSITIVITY_FALLBACK_MODEL;
    console.log(`Model: ${model} (OpenRouter)`);

    const configs = [
      { label: 'baseline', systemPrompt: agent.system_prompt },
      { label: 'changed', systemPrompt: agent.system_prompt + SENSITIVITY_CHANGED_SUFFIX },
      { label: 'bad', systemPrompt: SENSITIVITY_BAD_PROMPT },
    ];

    const metrics = new Map<string, EvalMetrics>();
    const service = app.container.evalService;
    console.log('config     recall   precision  grounding  invalid  cost');
    for (const c of configs) {
      // One run at a time: an agent cannot have two running runs.
      const { run, completion } = await service.startSensitivityRun(workspaceId, agent.id, {
        label: c.label,
        systemPrompt: c.systemPrompt,
        provider: 'openrouter',
        model,
      });
      await completion;
      const done = await service.getRun(workspaceId, run.id);
      if (done.status !== 'done' || !done.metrics) {
        console.error(`Run "${c.label}" ${done.status}: ${done.error ?? 'no metrics'}`);
        process.exitCode = 1;
        return;
      }
      const m = done.metrics;
      metrics.set(c.label, m);
      const cost = done.cost_usd === null ? '—' : `$${done.cost_usd.toFixed(4)}`;
      console.log(
        [
          c.label.padEnd(10),
          pct(m.recall).padEnd(8),
          pct(m.precision).padEnd(10),
          pct(m.grounding_pass_rate).padEnd(10),
          String(m.invalid_citations).padEnd(8),
          cost,
        ].join(' '),
      );
    }

    const verdict = checkSensitivity({
      baseline: metrics.get('baseline')!,
      changed: metrics.get('changed')!,
      bad: metrics.get('bad')!,
    });
    if (verdict.ok) {
      console.log('PASS');
    } else {
      console.log(`FAIL: ${verdict.failures.join(', ')}`);
      process.exitCode = 1;
    }
  } finally {
    await app.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
