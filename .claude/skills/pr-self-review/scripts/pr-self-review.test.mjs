// Run: node --test .claude/skills/pr-self-review/scripts/pr-self-review.test.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'pr-self-review.mjs');

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'pr-self-review-'));
  const put = (path, text) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
  const run = (args, input = '') =>
    spawnSync('node', [SCRIPT, ...args], { cwd: dir, input, encoding: 'utf8', env: { ...process.env, PR_SELF_REVIEW_BASE: 'main' } });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@t');
  git('config', 'user.name', 't');
  for (const s of [
    'react-best-practices',
    'frontend-ui-architecture',
    'drizzle-orm-patterns',
    'onion-architecture',
    'typescript-expert',
    'mermaid-diagram',
    'brand-new-skill',
  ]) {
    put(`.claude/skills/${s}/SKILL.md`, `# ${s}\n`);
  }
  put('lib/a.ts', 'export const a = 1;\nexport const b = 2;\n');
  git('add', '.');
  git('commit', '-qm', 'init');
  git('checkout', '-qb', 'feature');
  const commit = () => {
    git('add', '-A');
    git('commit', '-qm', 'wip', '--allow-empty');
  };
  return { dir, put, run, commit };
}

const hookInput = (command) => JSON.stringify({ tool_name: 'Bash', tool_input: { command } });

// Mirrors the real flow: commit, then review (the gate rejects uncommitted changes).
function review(r, findings) {
  r.commit();
  assert.equal(r.run(['checks']).status, 0);
  r.put('.git/findings.json', JSON.stringify({ findings }));
  const res = r.run(['record', '.git/findings.json']);
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
}

test('collect maps changed files to skills and reports unmapped skills', () => {
  const r = repo();
  r.put('client/src/X.tsx', 'export const X = () => null;\n');
  r.put('server/src/db/repo.ts', "import { eq } from 'drizzle-orm';\n");
  r.put('reviewer-core/src/review.ts', 'export const review = () => null;\n');
  r.put('client/src/X.test.tsx', 'export {};\n');
  r.put('server/src/db/repo.test.ts', 'export {};\n');
  r.put('pnpm-lock.yaml', 'lock\n');
  const out = JSON.parse(r.run(['collect']).stdout);
  const plan = Object.fromEntries(out.plan.map((p) => [p.skill, p.files.map((f) => f.path)]));
  assert.deepEqual(plan['react-best-practices'], ['client/src/X.tsx']);
  assert.deepEqual(plan['frontend-ui-architecture'], ['client/src/X.test.tsx', 'client/src/X.tsx']);
  assert.deepEqual(plan['drizzle-orm-patterns'], ['server/src/db/repo.ts']);
  assert.deepEqual(plan['onion-architecture'], [
    'reviewer-core/src/review.ts',
    'server/src/db/repo.test.ts',
    'server/src/db/repo.ts',
  ]);
  assert.deepEqual(plan['typescript-expert'], [
    'client/src/X.test.tsx',
    'client/src/X.tsx',
    'reviewer-core/src/review.ts',
    'server/src/db/repo.test.ts',
    'server/src/db/repo.ts',
  ]);
  assert.ok(!out.files.includes('pnpm-lock.yaml'));
  assert.deepEqual(out.unmapped_skills, ['brand-new-skill']);
});

test('critical on a changed line blocks gh pr create; other commands pass', () => {
  const r = repo();
  r.put('lib/a.ts', 'export const a = 1;\nexport const b = eval(x);\n');
  const summary = review(r, [{ skill: 'security', file: 'lib/a.ts', line: 2, severity: 'CRITICAL', title: 'eval' }]);
  assert.match(summary, /PR self-review: FAIL/);
  assert.equal(r.run(['hook'], hookInput('git status && gh pr create --fill')).status, 2);
  assert.equal(r.run(['hook'], hookInput('ls -la')).status, 0);
  assert.equal(r.run(['hook'], hookInput('x=$(GH_PAGER= gh pr merge 3)')).status, 2);
  assert.equal(r.run(['hook'], hookInput('gh pr new --fill')).status, 2);
  // Mentioning the command in text (commit message, grep pattern) is not running it.
  assert.equal(r.run(['hook'], hookInput("git commit -m 'hook blocks `gh pr create` now'")).status, 0);
  assert.equal(r.run(['hook'], hookInput('grep -n "gh pr create" README.md')).status, 0);
});

test('critical outside the diff, waived or rejected by verification does not block', () => {
  const r = repo();
  r.put('lib/a.ts', 'export const a = 1;\nexport const b = 3;\n// self-review-ignore: test fixture only\nexport const c = eval(x);\n');
  const summary = review(r, [
    { skill: 'security', file: 'lib/a.ts', line: 1, severity: 'CRITICAL', title: 'old code' },
    { skill: 'security', file: 'lib/a.ts', line: 4, severity: 'CRITICAL', title: 'waived eval' },
    { skill: 'security', file: 'lib/a.ts', line: 2, severity: 'CRITICAL', title: 'false alarm', verified: false },
  ]);
  assert.match(summary, /PR self-review: PASS/);
  assert.equal(r.run(['hook'], hookInput('gh pr merge 3 --squash')).status, 0);
});

test('a PASS goes stale when the changes move after the review', () => {
  const r = repo();
  r.put('lib/a.ts', 'export const a = 2;\n');
  review(r, []);
  assert.equal(r.run(['check']).status, 0);
  r.put('lib/new.ts', 'export {};\n');
  const dirty = r.run(['check']);
  assert.equal(dirty.status, 2);
  assert.match(dirty.stderr, /Uncommitted/);
  r.commit();
  const stale = r.run(['check']);
  assert.equal(stale.status, 2);
  assert.match(stale.stderr, /stale/);
});

test('a CRITICAL with a ./ path or no line in a changed file still blocks', () => {
  const r = repo();
  r.put('lib/a.ts', 'export const a = 1;\nexport const b = eval(x);\n');
  assert.match(review(r, [{ skill: 'security', file: './lib/a.ts', line: 2, severity: 'CRITICAL', title: 'eval' }]), /FAIL/);
  assert.match(review(r, [{ skill: 'security', file: 'lib/a.ts', line: null, severity: 'CRITICAL', title: 'eval' }]), /FAIL/);
  assert.match(review(r, [{ skill: 'security', file: 'lib/other.ts', line: null, severity: 'CRITICAL', title: 'not in diff' }]), /PASS/);
});

test('the gate fails closed on a corrupt verdict and on unparseable hook input', () => {
  const r = repo();
  r.put('.git/pr-self-review.json', '{ not json');
  const res = r.run(['hook'], hookInput('gh pr create --fill'));
  assert.equal(res.status, 2);
  assert.match(res.stderr, /could not verify/);
  assert.equal(r.run(['hook'], 'garbage && gh pr merge 1').status, 2);
  assert.equal(r.run(['hook'], 'garbage').status, 0);
});

test('record refuses to run without fresh checks', () => {
  const r = repo();
  r.put('.git/findings.json', '{"findings":[]}');
  assert.equal(r.run(['record', '.git/findings.json']).status, 1);
});
