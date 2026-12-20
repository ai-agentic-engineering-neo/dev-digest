// Covers:
// - slug rule (Resolved 9): lowercase, runs of non-alphanumerics become one dash, 48 char cap, id fallback, -2/-3 on collision
// - AC-3: buildManifest parses with AgentManifest and carries the agent fields and skill slugs
// - AC-13: versionComment is the generator version line
// - AC-15: findSecret names the path (never the value) for every credential shape and skips the runner; containsSecret
// - AC-19: applyEdits replaces editable known paths only; the runner and unknown paths are ignored
// - AC-26: installationState (active / pr_open / pr_closed)
// - AC-27: isOutdated on a changed hash or generator version
// - AC-32/33/34: ingestDecision ignore rules, no_artifact, invalid_artifact, ok with status, verdict and blockers from the artifact
// - AC-35: ciRunFields takes PR number, head SHA and URL from the run, never the artifact
// - AC-39: shouldSkipRefresh debounces automatic refreshes within 30 s, never manual ones
import { describe, it, expect } from 'vitest';
import { AgentManifest } from '@devdigest/shared';
import type { Agent, CiFile } from '@devdigest/shared';
import {
  applyEdits,
  assignSlugs,
  buildManifest,
  ciRunFields,
  containsSecret,
  findSecret,
  ingestDecision,
  installationState,
  isOutdated,
  shouldSkipRefresh,
  toSlug,
  versionComment,
  type WorkflowRunMeta,
} from '../src/modules/ci/domain.js';
import { RUNNER_PATH, WORKFLOW_PATH, ARTIFACT_MAX_BYTES } from '../src/modules/ci/constants.js';

const agent: Agent = {
  id: 'a1',
  name: 'Security Reviewer',
  description: 'd',
  provider: 'openrouter',
  model: 'deepseek/deepseek-v4-flash',
  system_prompt: 'Review for security issues.',
  enabled: true,
  version: 3,
  strategy: 'map-reduce',
  ci_fail_on: 'warning',
  repo_intel: true,
  skill_count: 2,
};

const file = (path: string, contents = 'x', editable = true): CiFile => ({ path, contents, editable });

describe('slugs', () => {
  it('lowercases and collapses non-alphanumeric runs into one dash, trimmed', () => {
    expect(toSlug('  Security  Reviewer!! ', 'agent-x')).toBe('security-reviewer');
    expect(toSlug('--Foo__Bar--', 'agent-x')).toBe('foo-bar');
  });

  it('caps the slug at 48 characters', () => {
    expect(toSlug('a'.repeat(80), 'agent-x').length).toBeLessThanOrEqual(48);
  });

  it('falls back when nothing alphanumeric is left (Cyrillic, empty)', () => {
    expect(toSlug('Ревьюер', 'agent-1234abcd')).toBe('agent-1234abcd');
    expect(toSlug('', 'agent-1234abcd')).toBe('agent-1234abcd');
  });

  it('assignSlugs numbers collisions in link order and uses the id prefix for empty names', () => {
    const slugs = assignSlugs(
      [
        { id: '1', name: 'Same' },
        { id: '2', name: 'same' },
        { id: '3', name: 'Same!' },
        { id: 'abcdef1234567890', name: '???' },
      ],
      'skill',
    );
    expect(slugs.get('1')).toBe('same');
    expect(slugs.get('2')).toBe('same-2');
    expect(slugs.get('3')).toBe('same-3');
    expect(slugs.get('abcdef1234567890')).toBe('skill-abcdef12');
  });
});

describe('buildManifest / versionComment', () => {
  it('AC-3: produces an object that parses with AgentManifest and carries the agent fields', () => {
    const m = buildManifest(agent, ['owasp', 'secrets']);
    const parsed = AgentManifest.parse(m);
    expect(parsed).toMatchObject({
      name: 'Security Reviewer',
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      system_prompt: 'Review for security issues.',
      skills: ['owasp', 'secrets'],
      strategy: 'map-reduce',
      ci_fail_on: 'warning',
    });
  });

  it('AC-13: the version comment names generator version 1', () => {
    expect(versionComment()).toBe('# devdigest-workflow: v1');
  });
});

describe('secrets', () => {
  // Built at runtime so no credential-shaped literal sits in the repo.
  const shapes: [string, string][] = [
    ['sk-', 'sk-' + 'a1'.repeat(15)],
    ['ghp_', 'ghp_' + 'A'.repeat(36)],
    ['ghs_', 'ghs_' + 'C'.repeat(40)],
    ['AIza', 'AIza' + 'd'.repeat(35)],
    ['github_pat_', 'github_pat_' + 'b'.repeat(30)],
    ['AKIA', 'AKIA' + 'Q'.repeat(16)],
    ['PEM', '-----BEGIN RSA PRIVATE ' + 'KEY-----'],
  ];

  it.each(shapes)('AC-15: %s shaped value is reported by path, not by value', (_n, value) => {
    const files = [file('.devdigest/skills/a.md', 'fine'), file('.devdigest/skills/b.md', `token: ${value}\n`)];
    const hit = findSecret(files);
    expect(hit).toEqual({ path: '.devdigest/skills/b.md' });
    expect(JSON.stringify(hit)).not.toContain(value);
    expect(containsSecret(value)).toBe(true);
  });

  it('AC-15: clean files give null and the runner path is never scanned', () => {
    expect(findSecret([file('.devdigest/skills/a.md', 'plain text')])).toBeNull();
    const runner = file(RUNNER_PATH, 'ghp_' + 'A'.repeat(36), false);
    expect(findSecret([runner])).toBeNull();
  });

  it('AC-15: a short sk- prefix is not a credential', () => {
    expect(containsSecret('sk-short')).toBe(false);
  });
});

describe('applyEdits', () => {
  const files: CiFile[] = [
    file('.devdigest/agents/a.yaml', 'old agent'),
    file(WORKFLOW_PATH, 'old workflow'),
    { path: RUNNER_PATH, contents: '', editable: false, size_bytes: 10 },
  ];

  it('AC-19: replaces an editable known path and keeps order', () => {
    const out = applyEdits(files, [{ path: WORKFLOW_PATH, contents: 'edited workflow' }]);
    expect(out.map((f) => f.path)).toEqual(files.map((f) => f.path));
    expect(out.find((f) => f.path === WORKFLOW_PATH)!.contents).toBe('edited workflow');
    expect(out.find((f) => f.path === '.devdigest/agents/a.yaml')!.contents).toBe('old agent');
  });

  it('AC-19: never replaces the runner and ignores unknown paths', () => {
    const out = applyEdits(files, [
      { path: RUNNER_PATH, contents: 'evil' },
      { path: '.devdigest/other.txt', contents: 'new' },
    ]);
    expect(out).toHaveLength(3);
    expect(out.find((f) => f.path === RUNNER_PATH)!.contents).toBe('');
    expect(out.some((f) => f.path === '.devdigest/other.txt')).toBe(false);
  });
});

describe('installationState', () => {
  it('AC-26: workflow on the default branch is active', () => {
    expect(installationState({ workflowOnDefault: true, prOpen: false })).toBe('active');
    expect(installationState({ workflowOnDefault: true, prOpen: true })).toBe('active');
  });
  it('AC-26: not merged and PR open is pr_open', () => {
    expect(installationState({ workflowOnDefault: false, prOpen: true })).toBe('pr_open');
  });
  it('AC-26: not merged and no open PR is pr_closed', () => {
    expect(installationState({ workflowOnDefault: false, prOpen: false })).toBe('pr_closed');
  });
});

describe('isOutdated', () => {
  const current = { hash: 'h1', version: 1 };
  it('AC-27: equal hash and version is current', () => {
    expect(isOutdated({ generator_version: 1, config_hash: 'h1' }, current)).toBe(false);
  });
  it('AC-27: a different hash is outdated', () => {
    expect(isOutdated({ generator_version: 1, config_hash: 'h0' }, current)).toBe(true);
  });
  it('AC-27: a different generator version is outdated', () => {
    expect(isOutdated({ generator_version: 0, config_hash: 'h1' }, current)).toBe(true);
  });
  it('AC-27: a never-recorded hash is outdated', () => {
    expect(isOutdated({ generator_version: null, config_hash: null }, current)).toBe(true);
  });
});

describe('shouldSkipRefresh', () => {
  const now = new Date('2026-12-20T12:00:00.000Z');
  const ago = (s: number): Date => new Date(now.getTime() - s * 1000);

  it('AC-39: an automatic refresh 10 s after the last check is skipped', () => {
    expect(shouldSkipRefresh(ago(10), now, false)).toBe(true);
  });
  it('AC-39: a manual refresh is never skipped', () => {
    expect(shouldSkipRefresh(ago(10), now, true)).toBe(false);
  });
  it('AC-39: an automatic refresh after 31 s, or with no previous check, runs', () => {
    expect(shouldSkipRefresh(ago(31), now, false)).toBe(false);
    expect(shouldSkipRefresh(null, now, false)).toBe(false);
  });
});

describe('ingestDecision', () => {
  const artifact = {
    findings_count: 2,
    critical: 1,
    warning: 1,
    suggestion: 0,
    cost_usd: 0.01,
    duration_ms: 1234,
    agent: 'Security Reviewer',
    version: '1',
    pr_number: 7,
    blockers: 1,
    verdict: 'request_changes',
  };
  const ok = (a: object = artifact) => JSON.stringify(a);

  it('AC-32: a skipped run is ignored', () => {
    expect(ingestDecision({ conclusion: 'skipped', artifactText: null, artifactTooLarge: false })).toEqual({ kind: 'ignore' });
  });
  it('AC-32: success with no artifact is ignored (the missing-runner notice path)', () => {
    expect(ingestDecision({ conclusion: 'success', artifactText: null, artifactTooLarge: false })).toEqual({ kind: 'ignore' });
  });
  it('AC-32: failure with no artifact is failed / no_artifact', () => {
    expect(ingestDecision({ conclusion: 'failure', artifactText: null, artifactTooLarge: false })).toEqual({
      kind: 'failed',
      reason: 'no_artifact',
    });
  });

  it('AC-33: text that is not JSON is invalid_artifact', () => {
    expect(ingestDecision({ conclusion: 'success', artifactText: 'not json', artifactTooLarge: false })).toEqual({
      kind: 'failed',
      reason: 'invalid_artifact',
    });
  });
  it('AC-33: a string findings_count is invalid_artifact', () => {
    const text = ok({ ...artifact, findings_count: '2' });
    expect(ingestDecision({ conclusion: 'success', artifactText: text, artifactTooLarge: false })).toEqual({
      kind: 'failed',
      reason: 'invalid_artifact',
    });
  });
  it('AC-33: a too large artifact is invalid_artifact', () => {
    expect(ingestDecision({ conclusion: 'success', artifactText: null, artifactTooLarge: true })).toEqual({
      kind: 'failed',
      reason: 'invalid_artifact',
    });
    const big = ok({ ...artifact, agent: 'x'.repeat(ARTIFACT_MAX_BYTES + 1) });
    expect(ingestDecision({ conclusion: 'success', artifactText: big, artifactTooLarge: false })).toEqual({
      kind: 'failed',
      reason: 'invalid_artifact',
    });
  });
  it('AC-33: an artifact carrying a credential-shaped value is invalid_artifact', () => {
    const text = ok({ ...artifact, agent: 'ghp_' + 'A'.repeat(36) });
    expect(ingestDecision({ conclusion: 'success', artifactText: text, artifactTooLarge: false })).toEqual({
      kind: 'failed',
      reason: 'invalid_artifact',
    });
  });

  it('AC-34: a valid artifact is ok with status succeeded and its verdict and blockers', () => {
    const d = ingestDecision({ conclusion: 'success', artifactText: ok(), artifactTooLarge: false });
    expect(d.kind).toBe('ok');
    if (d.kind !== 'ok') return;
    expect(d.status).toBe('succeeded');
    expect(d.artifact.verdict).toBe('request_changes');
    expect(d.artifact.blockers).toBe(1);
  });
  it('AC-34: zero findings gives status no_findings', () => {
    const text = ok({ ...artifact, findings_count: 0, critical: 0, warning: 0, blockers: 0, verdict: 'approve' });
    const d = ingestDecision({ conclusion: 'success', artifactText: text, artifactTooLarge: false });
    expect(d).toMatchObject({ kind: 'ok', status: 'no_findings' });
  });
});

describe('ciRunFields', () => {
  const run: WorkflowRunMeta = {
    id: 555,
    conclusion: 'success',
    html_url: 'https://github.com/acme/widgets/actions/runs/555',
    head_sha: 'abc123',
    pr_number: 42,
    head_repo: 'acme/widgets',
    event: 'pull_request',
    run_started_at: '2026-12-19T10:00:00Z',
    created_at: '2026-12-19T09:59:00Z',
  };
  const artifact = {
    findings_count: 3,
    critical: 1,
    warning: 1,
    suggestion: 1,
    cost_usd: 0.02,
    duration_ms: 4000,
    agent: 'A',
    version: '1',
    pr_number: 999,
    blockers: 1,
    verdict: 'request_changes' as const,
  };

  it('AC-35: PR number, head SHA and URL come from the run, not the artifact', () => {
    const f = ciRunFields(run, { kind: 'ok', artifact, status: 'succeeded' });
    expect(f).toMatchObject({
      github_run_id: 555,
      pr_number: 42,
      head_sha: 'abc123',
      github_url: run.html_url,
      status: 'succeeded',
      verdict: 'request_changes',
      findings_count: 3,
      critical: 1,
      cost_usd: 0.02,
      duration_ms: 4000,
    });
    expect(new Date(f.ran_at as string | Date).toISOString()).toBe('2026-12-19T10:00:00.000Z');
  });

  it('AC-35: a run with no PR keeps pr_number null and ran_at falls back to created_at', () => {
    const f = ciRunFields(
      { ...run, pr_number: null, run_started_at: null },
      { kind: 'ok', artifact, status: 'succeeded' },
    );
    expect(f.pr_number).toBeNull();
    expect(new Date(f.ran_at as string | Date).toISOString()).toBe('2026-12-19T09:59:00.000Z');
  });

  it('AC-32/33: a failed decision keeps the reason and nulls every artifact-derived field', () => {
    const f = ciRunFields({ ...run, conclusion: 'failure' }, { kind: 'failed', reason: 'invalid_artifact' });
    expect(f).toMatchObject({
      status: 'failed',
      reason: 'invalid_artifact',
      pr_number: 42,
      verdict: null,
      findings_count: null,
      cost_usd: null,
      duration_ms: null,
    });
  });
});
