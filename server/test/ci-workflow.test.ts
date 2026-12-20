// Covers:
// - AC-4: the review step runs `node .devdigest/runner/index.js`; every `uses:` starts with `actions/`
// - AC-5: `pull_request` with exactly the chosen types (default opened + synchronize); never pull_request_target
// - AC-6: DEVDIGEST_POST_AS equals the chosen value; the two credentials appear only as `${{ secrets.* }}`
// - AC-7: `pull-requests: write` unless post_as is none (then read); `contents: read` always
// - AC-8: the job `if:` compares the PR head repo with `github.repository`
// - AC-9: a step restoring `.devdigest` from the base SHA runs before the review step
// - AC-10: the review step is guarded by a file-exists check that writes a ::notice:: and exits 0
// - AC-11: an upload step named `devdigest-result` with `if: always()`
// - AC-12: every `run:` block is constant (no `${{ }}`, identical for every option set)
// - AC-13: the first line is the generator version comment
import { describe, it, expect } from 'vitest';
import { parse } from 'yaml';
import { renderWorkflow } from '../src/modules/ci/workflow.js';
import { GENERATOR_VERSION } from '../src/modules/ci/constants.js';

type Opts = Parameters<typeof renderWorkflow>[0];

interface Step {
  name?: string;
  uses?: string;
  if?: string;
  run?: string;
  env?: Record<string, string>;
  with?: Record<string, string>;
}
interface Workflow {
  on: { pull_request: { types: string[] }; [k: string]: unknown };
  permissions: Record<string, string>;
  jobs: { review: { if: string; steps: Step[] } };
}

const DEFAULT: Opts = { postAs: 'github_review', triggers: ['opened', 'synchronize'] };

const load = (opts: Opts = DEFAULT): { text: string; wf: Workflow; steps: Step[] } => {
  const text = renderWorkflow(opts);
  const wf = parse(text) as Workflow;
  return { text, wf, steps: wf.jobs.review.steps };
};

const reviewStep = (steps: Step[]): Step => steps.find((s) => s.run?.includes('.devdigest/runner/index.js') && s.env)!;
const restoreStep = (steps: Step[]): Step => steps.find((s) => s.env?.BASE_SHA !== undefined)!;

describe('renderWorkflow', () => {
  it('AC-13: starts with the generator version comment', () => {
    const { text } = load();
    expect(text.split('\n')[0]).toBe(`# devdigest-workflow: v${GENERATOR_VERSION}`);
  });

  it('AC-5: defaults to opened + synchronize on pull_request', () => {
    const { wf } = load();
    expect(wf.on.pull_request.types).toEqual(['opened', 'synchronize']);
  });

  it('AC-5: honours the chosen trigger types and never uses pull_request_target', () => {
    const { text, wf } = load({ postAs: 'github_review', triggers: ['reopened'] });
    expect(wf.on.pull_request.types).toEqual(['reopened']);
    expect(text).not.toContain('pull_request_target');
    expect(Object.keys(wf.on)).toEqual(['pull_request']);
  });

  it('AC-4: runs the bundled runner and only uses actions/* steps', () => {
    const { steps } = load();
    const uses = steps.filter((s) => s.uses).map((s) => s.uses!);
    expect(uses.length).toBeGreaterThan(0);
    for (const u of uses) expect(u.startsWith('actions/')).toBe(true);
    expect(reviewStep(steps).run).toContain('node .devdigest/runner/index.js');
  });

  it.each(['github_review', 'pr_comment', 'none'] as const)('AC-6: DEVDIGEST_POST_AS is %s and credentials are secret refs', (postAs) => {
    const { text, steps } = load({ postAs, triggers: ['opened'] });
    const env = reviewStep(steps).env!;
    expect(env.DEVDIGEST_POST_AS).toBe(postAs);
    expect(env.OPENROUTER_API_KEY).toBe('${{ secrets.OPENROUTER_API_KEY }}');
    expect(env.GITHUB_TOKEN).toBe('${{ secrets.GITHUB_TOKEN }}');
    // No literal credential anywhere else in the file.
    const exprs = [...text.matchAll(/\$\{\{\s*([^}]*?)\s*\}\}/g)].map((m) => m[1]);
    for (const e of exprs) {
      expect(
        /^(secrets\.[A-Z_]+|github\.event\.pull_request\.(base\.sha|number|head\.repo\.full_name)|github\.repository)$/.test(e!),
      ).toBe(true);
    }
  });

  it.each([
    ['github_review', 'write'],
    ['pr_comment', 'write'],
    ['none', 'read'],
  ] as const)('AC-7: post_as %s gives pull-requests: %s and contents: read', (postAs, level) => {
    const { wf } = load({ postAs, triggers: ['opened'] });
    expect(wf.permissions['pull-requests']).toBe(level);
    expect(wf.permissions.contents).toBe('read');
  });

  it('AC-8: the job only runs for PRs from the same repository', () => {
    const { wf } = load();
    expect(wf.jobs.review.if).toBe('github.event.pull_request.head.repo.full_name == github.repository');
  });

  it('AC-9: restores .devdigest from the base SHA before the review step, through env only', () => {
    const { steps } = load();
    const restore = restoreStep(steps);
    expect(steps.indexOf(restore)).toBeLessThan(steps.indexOf(reviewStep(steps)));
    expect(restore.env!.BASE_SHA).toBe('${{ github.event.pull_request.base.sha }}');
    expect(restore.run).toContain('"$BASE_SHA"');
    expect(restore.run).toContain('.devdigest');
    expect(restore.run).not.toContain('${{');
  });

  it('AC-10: a missing runner writes a notice and exits 0 instead of failing', () => {
    const run = reviewStep(load().steps).run!;
    expect(run).toContain('.devdigest/runner/index.js');
    expect(run).toContain('::notice::');
    expect(run).toMatch(/exit 0/);
    expect(run.indexOf('::notice::')).toBeLessThan(run.indexOf('node .devdigest/runner/index.js'));
  });

  it('AC-11: uploads devdigest-result even when the review step fails', () => {
    const upload = load().steps.find((s) => s.uses?.startsWith('actions/upload-artifact'))!;
    expect(upload.if).toBe('always()');
    expect(upload.with!.name).toBe('devdigest-result');
  });

  it('AC-12: run blocks are constant and identical for every option set', () => {
    const runs = (o: Opts): string[] =>
      load(o)
        .steps.filter((s) => s.run)
        .map((s) => s.run!);
    const base = runs(DEFAULT);
    for (const r of base) expect(r).not.toContain('${{');
    expect(runs({ postAs: 'none', triggers: ['reopened'] })).toEqual(base);
    expect(runs({ postAs: 'pr_comment', triggers: ['opened', 'synchronize', 'reopened'] })).toEqual(base);
  });
});
