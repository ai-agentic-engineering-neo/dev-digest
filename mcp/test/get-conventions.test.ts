import { afterEach, describe, expect, it } from 'vitest';
import { envelope, repo, setup, type Harness, type Routes } from './helpers/fake-api.js';

let h: Harness | undefined;
afterEach(async () => {
  await h?.close();
  h = undefined;
});

const conventions = (over: Record<string, unknown> = {}) => ({
  repo_id: 'repo-1',
  full_name: 'acme/payments-api',
  index: { status: 'full', degraded: false, reason: null },
  samples: ['src/payments/service.ts', 'src/payments/routes.ts'],
  clone_available: true,
  files: [{ path: 'CLAUDE.md', source: 'agent_instructions', bytes: 9, content: 'Use tabs.', truncated: false }],
  omitted_files: ['docs/CONTRIBUTING-huge.md'],
  ...over,
});
const skill = (over: Record<string, unknown> = {}) => ({
  id: 's-1',
  name: 'No raw SQL',
  description: 'Use the query builder',
  type: 'convention',
  body: 'ALWAYS use the query builder.',
  enabled: true,
  ...over,
});

const routes = (extra: Routes = {}): Routes => ({
  'GET /repos': { body: [repo()] },
  'GET /repos/repo-1/conventions': { body: conventions() },
  'GET /skills': { body: [skill(), skill({ id: 's-2', name: 'Disabled rule', enabled: false })] },
  ...extra,
});
const ARGS = { repo: 'acme/payments-api' };

describe('get_conventions (DoD-14)', () => {
  it('returns three labelled sections; clone files are wrapped, DevDigest skills are NOT', async () => {
    h = await setup({ routes: routes() });
    const r = await h.call('get_conventions', ARGS);

    expect(r.isError).toBe(false);
    const files = r.text.indexOf('## Convention files from acme/payments-api clone');
    const samples = r.text.indexOf('## Representative files');
    const rules = r.text.indexOf('## DevDigest review rules');
    expect(files).toBeGreaterThanOrEqual(0);
    expect(samples).toBeGreaterThan(files);
    expect(rules).toBeGreaterThan(samples);

    expect(r.text.slice(files, samples)).toContain('<devdigest-data kind="convention-file" source="CLAUDE.md">');
    expect(r.text.slice(files, samples)).toContain('Use tabs.');
    expect(r.text.slice(files, samples)).toContain('docs/CONTRIBUTING-huge.md'); // omitted listing
    expect(r.text.slice(samples, rules)).toContain('- src/payments/service.ts');

    const rulesSection = r.text.slice(rules);
    expect(rulesSection).toContain('No raw SQL');
    expect(rulesSection).toContain('ALWAYS use the query builder.');
    expect(rulesSection).not.toContain('devdigest-data');
    expect(rulesSection).not.toContain('Disabled rule');
    expect(r.text).not.toContain('clone_path');
  });

  it('unindexed repo gives a partial result with a Resync hint, not an error', async () => {
    h = await setup({
      routes: routes({
        'GET /repos/repo-1/conventions': {
          body: conventions({ index: { status: 'failed', degraded: true, reason: 'not indexed yet' }, samples: [] }),
        },
      }),
    });
    const r = await h.call('get_conventions', ARGS);
    expect(r.isError).toBe(false);
    expect(r.text).toContain('status failed');
    expect(r.text).toContain('not indexed yet');
    expect(r.text).toMatch(/Resync/);
  });

  it('clone_available:false says the repo is not cloned and has no file blocks', async () => {
    h = await setup({
      routes: routes({
        'GET /repos/repo-1/conventions': {
          body: conventions({ clone_available: false, files: [], omitted_files: [] }),
        },
      }),
    });
    const r = await h.call('get_conventions', ARGS);
    expect(r.isError).toBe(false);
    expect(r.text).toContain('Clone not available');
    expect(r.text).not.toContain('<devdigest-data');
  });

  it('one failing source degrades that section only; both failing is an error', async () => {
    h = await setup({
      routes: routes({ 'GET /repos/repo-1/conventions': envelope(500, 'internal', 'boom') }),
    });
    const partial = await h.call('get_conventions', ARGS);
    expect(partial.isError).toBe(false);
    expect(partial.text).toContain('unavailable');
    expect(partial.text).toContain('ALWAYS use the query builder.');
    await h.close();

    h = await setup({ routes: routes({ 'GET /skills': envelope(500, 'internal', 'skills down') }) });
    const skillsDown = await h.call('get_conventions', ARGS);
    expect(skillsDown.isError).toBe(false);
    expect(skillsDown.text).toContain('Use tabs.');
    expect(skillsDown.text).toContain('unavailable');
    await h.close();

    h = await setup({
      routes: routes({
        'GET /repos/repo-1/conventions': envelope(500, 'internal', 'boom'),
        'GET /skills': envelope(500, 'internal', 'skills down'),
      }),
    });
    const both = await h.call('get_conventions', ARGS);
    expect(both.isError).toBe(true);
  });

  it('repo not connected → add it in the DevDigest UI', async () => {
    h = await setup({ routes: routes({ 'GET /repos': { body: [] } }) });
    const r = await h.call('get_conventions', ARGS);
    expect(r.isError).toBe(true);
    expect(r.text).toContain('DevDigest UI');
  });

  it('bounds the output at 30,000 chars even if the API over-delivers, and bounds skills', async () => {
    const files = Array.from({ length: 20 }, (_, i) => ({
      path: `docs/F${i}.md`,
      source: 'contributing',
      bytes: 6_000,
      content: 'x'.repeat(6_000),
      truncated: true,
    }));
    const skills = Array.from({ length: 10 }, (_, i) => skill({ id: `s${i}`, name: `Rule ${i}`, body: 'y'.repeat(5_000) }));
    h = await setup({
      routes: routes({
        'GET /repos/repo-1/conventions': { body: conventions({ files }) },
        'GET /skills': { body: skills },
      }),
    });
    const r = await h.call('get_conventions', ARGS);
    expect(r.text.length).toBeLessThanOrEqual(30_000);
    expect(r.text).toContain('[output truncated');

    // Skills alone: each body is clipped and the section total is bounded.
    h = await (async () => {
      await h!.close();
      return setup({
        routes: routes({
          'GET /repos/repo-1/conventions': { body: conventions({ files: [] }) },
          'GET /skills': { body: skills },
        }),
      });
    })();
    const skillsOnly = await h.call('get_conventions', ARGS);
    expect(skillsOnly.text).toMatch(/\d+ more skills omitted/);
    expect(skillsOnly.text.length).toBeLessThan(10_000);
  });
});
