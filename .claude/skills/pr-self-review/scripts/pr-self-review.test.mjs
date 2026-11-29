// Tests for pr-self-review scripts. Run: node --test .claude/skills/pr-self-review/scripts/pr-self-review.test.mjs
// Unit tests for the pure helpers + end-to-end runs of prepare/finalize/gate in throwaway git repos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assessCoverage, gateDecision, globToRegExp, guardedAction, movesHead, readJson, skillsForFile } from './lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const routing = JSON.parse(readFileSync(join(HERE, '..', 'references', 'routing.json'), 'utf8'));

// ---------- unit ----------

test('globToRegExp: **, *, {a,b}', () => {
  assert.ok(globToRegExp('client/src/**/*.{ts,tsx}').test('client/src/app/page.tsx'));
  assert.ok(globToRegExp('client/src/**/*.{ts,tsx}').test('client/src/x.ts'));
  assert.ok(!globToRegExp('client/src/**/*.{ts,tsx}').test('client/src/x.css'));
  assert.ok(globToRegExp('**/pnpm-lock.yaml').test('pnpm-lock.yaml'));
  assert.ok(globToRegExp('**/pnpm-lock.yaml').test('server/pnpm-lock.yaml'));
  assert.ok(!globToRegExp('server/src/db/migrations/*.sql').test('server/src/db/migrations/meta/x.sql'));
});

test('routing: UI files go to UI skills, backend files to backend skills', () => {
  const route = (path, added = '') => skillsForFile(routing, { path, status: 'M' }, () => added).sort();
  const ui = route('client/src/app/repos/page.tsx');
  assert.ok(ui.includes('frontend-architecture') && ui.includes('react-best-practices') && ui.includes('next-best-practices'));
  assert.ok(!ui.some((s) => ['onion-architecture', 'fastify-best-practices', 'drizzle-orm-patterns'].includes(s)));

  const be = route('server/src/modules/pulls/http/routes.ts');
  assert.ok(be.includes('onion-architecture') && be.includes('fastify-best-practices') && be.includes('security'));
  assert.ok(!be.some((s) => ['frontend-architecture', 'react-best-practices', 'next-best-practices'].includes(s)));

  assert.deepEqual(route('server/src/db/migrations/0010_x.sql'), ['postgresql-table-design']);
  assert.deepEqual(route('client/pnpm-lock.yaml'), []);
  assert.deepEqual(skillsForFile(routing, { path: 'client/src/app/page.tsx', status: 'D' }, () => ''), []);
  assert.ok(route('reviewer-core/src/parse.ts', "import { z } from 'zod'").includes('zod'));
  assert.ok(!route('reviewer-core/src/parse.ts', 'const a = 1').includes('zod'));
  assert.ok(route('client/src/components/Card.test.tsx').includes('react-testing-library'));
  assert.ok(!route('client/src/components/Card.test.tsx').includes('react-best-practices'));
});

test('routing: every skill folder is routed or listed as not a reviewer', () => {
  const skillsDir = join(HERE, '..', '..');
  const names = execFileSync('ls', [skillsDir], { encoding: 'utf8' }).split('\n').filter((n) => existsSync(join(skillsDir, n, 'SKILL.md')));
  const known = new Set([...Object.keys(routing.skills), ...routing.notReviewers]);
  assert.deepEqual(names.filter((n) => !known.has(n)), []);
});

test('guardedAction: detects push / PR commands, ignores quoted text', () => {
  assert.equal(guardedAction('git push -u origin HEAD'), 'push');
  assert.equal(guardedAction('cd server && git push'), 'push');
  assert.equal(guardedAction('git -C /repo push'), 'push');
  assert.equal(guardedAction('gh pr create --fill'), 'pr');
  assert.equal(guardedAction('gh pr merge 12 --squash'), 'pr');
  assert.equal(guardedAction('gh pr ready'), 'pr');
  assert.equal(guardedAction('gh pr ready --undo'), null);
  assert.equal(guardedAction('git commit -m "then git push"'), null);
  assert.equal(guardedAction('git push origin --delete old-branch'), null);
  assert.equal(guardedAction('gh pr view 12'), null);
  assert.equal(guardedAction('git status'), null);
});

const LIMITS = { maxFiles: 2, maxLines: 10, riskyPaths: ['server/src/adapters/**'] };
const crit = { severity: 'critical', key: 'k', file: 'a.ts', line: 3, title: 'T', skill: 'security' };
const cover = (over = {}) => assessCoverage({ files: [{ path: 'a.ts', hash: 'h1', skills: ['security'] }], lines: () => 500, smallChange: LIMITS, ...over });
const reviewedAs = (hash, findings = []) => ({ security: { files: { 'a.ts': { hash, findings } } } });

test('assessCoverage: reviewed content is covered by blob id, whatever the commit', () => {
  assert.deepEqual(cover({ cache: reviewedAs('h1') }).uncovered, []);
  assert.equal(cover({ cache: reviewedAs('h0') }).uncovered.length, 1);
  assert.equal(cover().small, false, '500 lines');
  assert.equal(cover({ lines: () => 3 }).small, true);
});

test('assessCoverage: risky paths and files with an earlier critical are never small', () => {
  const risky = assessCoverage({ files: [{ path: 'server/src/adapters/x.ts', hash: 'h', skills: ['security'] }], lines: () => 1, smallChange: LIMITS });
  assert.equal(risky.small, false);
  const edited = cover({ cache: reviewedAs('h0', [crit]), lines: () => 1 });
  assert.equal(edited.small, false);
  assert.deepEqual(edited.criticals, [], 'the old finding is about other content');
  assert.equal(cover({ cache: reviewedAs('h1', [crit]) }).criticals.length, 1);
  assert.equal(cover({ cache: reviewedAs('h1', [crit]), waivers: [{ key: 'k' }] }).criticals.length, 0);
  assert.equal(cover({ blocking: [{ ...crit, hash: 'h1' }] }).criticals.length, 1);
});

test('gateDecision: criticals and broken checks block both; unreviewed bulk blocks only the PR', () => {
  const ok = { checks: [], checkFindings: [], coverage: cover({ cache: reviewedAs('h1') }) };
  const decide = (action, over) => gateDecision({ ...ok, action, ...over });
  assert.equal(decide('pr').status, 'success');
  assert.equal(decide('push', { coverage: cover() }).allow, true);
  assert.equal(decide('pr', { coverage: cover() }).allow, false);
  assert.equal(decide('pr', { coverage: cover({ lines: () => 3 }) }).allow, true);
  assert.equal(decide('push', { checks: [{ name: 'x', status: 'error' }] }).allow, false);
  const blocked = decide('push', { coverage: cover({ cache: reviewedAs('h1', [crit]) }) });
  assert.equal(blocked.status, 'failure');
  assert.match(blocked.reason, /a\.ts:3 T/);
});

test('movesHead: a commit chained before a push is refused', () => {
  assert.ok(movesHead('git commit -am x && git push'));
  assert.ok(movesHead('git -C /r merge main; gh pr create'));
  assert.ok(!movesHead('git push'));
  assert.ok(!movesHead('gh pr merge 3 --squash'));
  assert.ok(!movesHead('git push -u origin merge-fix'));
  assert.ok(!movesHead('git log && git push'));
});

// ---------- end-to-end in a temp repo ----------

const SCRIPTS = HERE;
function makeRepo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'prsr-'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...a], { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  writeFiles(dir, files);
  git('add', '-A');
  git('commit', '-qm', 'base');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD'); // the gate compares against config.base
  git('checkout', '-qb', 'feature');
  return { dir, git };
}
function writeFiles(dir, files) {
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), c);
  }
}
const node = (dir, script, ...args) => spawnSync(process.execPath, [join(SCRIPTS, script), ...args], { cwd: dir, encoding: 'utf8' });
const state = (dir, name) => readJson(join(dir, '.claude', 'pr-self-review', name));
const gate = (dir, command) => spawnSync(process.execPath, [join(SCRIPTS, 'gate.mjs')], {
  cwd: dir, encoding: 'utf8', input: JSON.stringify({ hook_event_name: 'PreToolUse', cwd: dir, tool_input: { command } }),
});

test('e2e: edited migration + committed .env block; user waiver unblocks push, a risky path still needs review for a PR', (t) => {
  const { dir, git } = makeRepo({ 'server/src/db/migrations/0000_init.sql': 'create table a (id int);\n', 'README.md': 'x\n' });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFiles(dir, { 'server/src/db/migrations/0000_init.sql': 'create table a (id bigint);\n', 'server/.env': 'KEY=1\n' });
  git('add', '-A'); git('commit', '-qm', 'change');

  assert.equal(node(dir, 'prepare.mjs', '--base', 'main', '--quick').status, 0);
  const plan = state(dir, 'run/plan.json');
  assert.deepEqual(plan.checkFindings.map((f) => f.rule).sort(), ['immutable-migrations', 'no-env-files']);

  const fin = node(dir, 'finalize.mjs');
  assert.equal(fin.status, 1, fin.stdout + fin.stderr);
  assert.equal(state(dir, 'last-run.json').verdict, 'block');
  const g = gate(dir, 'git push -u origin HEAD');
  assert.equal(g.status, 2);
  assert.match(g.stderr, /critical finding/);

  const keys = state(dir, 'last-run.json').blocking.map((b) => b.key);
  writeFileSync(join(dir, '.claude/pr-self-review/waivers.json'), JSON.stringify(keys.map((key) => ({ key, reason: 'test waiver', approvedAt: '2026-11-29' }))));
  assert.equal(node(dir, 'finalize.mjs').status, 0);
  assert.equal(gate(dir, 'git push').status, 0);
  const pr = gate(dir, 'gh pr create --fill');
  assert.equal(pr.status, 2, 'an unreviewed migration is a risky path, however small');
  assert.match(pr.stderr, /risky path/);
  assert.match(readFileSync(join(dir, '.claude/pr-self-review/pr-body.md'), 'utf8'), /test waiver/);
});

test('e2e: a check that cannot run makes the verdict incomplete (never a silent pass)', (t) => {
  const { dir, git } = makeRepo({ 'server/src/vendor/shared/a.ts': 'export const A = 1;\n', 'client/src/vendor/shared/a.ts': 'export const A = 1;\n' });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFiles(dir, { 'server/src/vendor/shared/a.ts': 'export const A = 2;\n' });
  git('commit', '-qam', 'one copy');
  node(dir, 'prepare.mjs', '--base', 'main', '--quick');
  const plan = state(dir, 'run/plan.json');
  assert.ok(plan.checkFindings.some((f) => f.rule === 'shared-contract-both-copies'));
  assert.equal(plan.checks.find((c) => c.name === 'onion-layers').status, 'error'); // no checker in this repo
  assert.equal(node(dir, 'finalize.mjs').status, 3);
  assert.equal(state(dir, 'last-run.json').verdict, 'incomplete');
});

test('e2e: reviewer criticals are grounded, verified, cached', (t) => {
  const base = Array.from({ length: 30 }, (_, i) => `export const v${i} = ${i};`).join('\n') + '\n';
  const { dir, git } = makeRepo({ 'reviewer-core/src/parse.ts': base });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const changed = base.replace('export const v20 = 20;', "import { z } from 'zod';\nexport const S = z.object({ a: z.any() }).parse(JSON.parse(process.argv[2]));");
  writeFiles(dir, { 'reviewer-core/src/parse.ts': changed });
  git('commit', '-qam', 'zod');

  assert.equal(node(dir, 'prepare.mjs', '--base', 'main').status, 0);
  assert.deepEqual(state(dir, 'run/plan.json').groups, [], 'zod is not a blocking skill');
  assert.equal(node(dir, 'prepare.mjs', '--base', 'main', '--deep').status, 0);
  const plan = state(dir, 'run/plan.json');
  const g = plan.groups.find((x) => x.area === 'zod');
  assert.ok(g, 'zod reviewer group exists');
  assert.match(readFileSync(g.promptPath, 'utf8'), /reviewer-core\/src\/parse\.ts/);
  for (const other of plan.groups.filter((x) => x !== g)) writeFileSync(other.findingsPath, '{"status":"ok","findings":[]}');

  // One critical on a changed line, one "critical" on old code (line 2): the second is demoted.
  const f = (line, rule) => ({ file: 'reviewer-core/src/parse.ts', line, rule, severity: 'critical', confidence: 'high', title: `t ${rule}`, evidence: 'x', why: 'w', fix: 'f' });
  writeFileSync(g.findingsPath, JSON.stringify({ status: 'ok', findings: [f(22, 'parse-throws'), f(2, 'old-code')] }));

  const vp = node(dir, 'finalize.mjs', '--verify-prompts');
  assert.match(vp.stdout, /parse-throws/);
  assert.doesNotMatch(vp.stdout, /old-code/);
  assert.equal(node(dir, 'finalize.mjs').status, 3, 'unverified critical → incomplete');

  const key = vp.stdout.match(/verify (\w+) \[model/)[1];
  const vfile = join(dir, '.claude/pr-self-review/run/verify', `${key}.json`);
  writeFileSync(vfile, JSON.stringify({ key, verdict: 'confirmed', reason: 'real' }));
  assert.equal(node(dir, 'finalize.mjs').status, 1);
  const last = state(dir, 'last-run.json');
  assert.equal(last.counts.critical, 1);
  assert.equal(last.counts.high, 1, 'old-code critical demoted to high');

  writeFileSync(vfile, JSON.stringify({ key, verdict: 'rejected', severity: 'medium', reason: 'guarded' }));
  assert.equal(node(dir, 'finalize.mjs').status, 0);
  assert.match(readFileSync(join(dir, '.claude/pr-self-review/feedback.jsonl'), 'utf8'), /critical-rejected/);

  // Nothing changed → nothing to review again; findings come from cache.
  node(dir, 'prepare.mjs', '--base', 'main', '--deep');
  const again = state(dir, 'run/plan.json');
  assert.equal(again.groups.length, 0);
  assert.ok(again.cachedFindings.some((x) => x.rule === 'parse-throws' && x.verification?.verdict === 'rejected'));
  assert.equal(node(dir, 'finalize.mjs').status, 0);
  assert.equal(gate(dir, 'gh pr create --fill').status, 0);
});

test('e2e: the gate judges content, so committing reviewed code or editing docs needs no new run', (t) => {
  const file = 'server/src/modules/pulls/application/list.ts';
  const body = (n, tag) => Array.from({ length: n }, (_, i) => `export const ${tag}${i} = ${i};`).join('\n') + '\n';
  const { dir, git } = makeRepo({ 'insights.md': 'x\n' });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // The layer checker is another skill's tool: a stub that reports no violations.
  writeFiles(dir, { '.claude/skills/onion-architecture/scripts/check-layers.mjs': "console.log('check-layers: ok');\n" });
  git('add', '-A'); git('commit', '-qm', 'stub');
  writeFiles(dir, { [file]: body(150, 'a') });
  git('add', '-A'); git('commit', '-qm', 'big');
  const blocked = gate(dir, 'gh pr create --fill');
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /review needed/);
  assert.equal(gate(dir, 'git push').status, 0, 'push needs no review');

  // Review uncommitted content, then commit exactly that.
  writeFiles(dir, { [file]: body(150, 'b') });
  node(dir, 'prepare.mjs', '--base', 'main');
  const plan = state(dir, 'run/plan.json');
  assert.deepEqual(plan.groups.map((g) => g.id), ['backend-1']);
  writeFileSync(plan.groups[0].findingsPath, '{"status":"ok","findings":[]}');
  assert.equal(node(dir, 'finalize.mjs').status, 0);
  git('commit', '-qam', 'reviewed');
  assert.equal(gate(dir, 'gh pr create --fill').status, 0);

  // Docs, dirty tree: still open.
  writeFiles(dir, { 'insights.md': 'lesson\n' });
  assert.equal(gate(dir, 'gh pr create --fill').status, 0);
  git('commit', '-qam', 'docs');
  assert.equal(gate(dir, 'gh pr create --fill').status, 0);

  // A small edit passes with a warning; the allowance is measured from the last review, so it adds up.
  appendFileSync(join(dir, file), body(60, 'c'));
  git('commit', '-qam', 'small');
  const small = gate(dir, 'gh pr create --fill');
  assert.equal(small.status, 0, small.stderr);
  assert.match(small.stdout, /without review/);
  appendFileSync(join(dir, file), body(60, 'd'));
  git('commit', '-qam', 'creeping');
  assert.equal(gate(dir, 'gh pr create --fill').status, 2);
});

test('e2e: a secret blocks a push although no review ever ran', (t) => {
  const { dir, git } = makeRepo({ 'README.md': 'x\n' });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFiles(dir, { 'notes.txt': `key AKIA${'A'.repeat(16)}\n` });
  git('add', '-A'); git('commit', '-qm', 'leak');
  const g = gate(dir, 'git push');
  assert.equal(g.status, 2);
  assert.match(g.stderr, /Credential-like/);
});

test('e2e: two skills quoting the same code on nearby lines collapse into one finding', (t) => {
  const { dir, git } = makeRepo({ 'server/src/modules/pulls/http/routes.ts': 'export const a = 1;\n' });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFiles(dir, { 'server/src/modules/pulls/http/routes.ts': "import { db } from '../../../db/client.js';\nimport { sql } from 'drizzle-orm';\nexport const a = 1;\n" });
  git('commit', '-qam', 'db');
  node(dir, 'prepare.mjs', '--base', 'main', '--deep');
  const plan = state(dir, 'run/plan.json');
  const mk = (line, rule, severity, title) => ({ file: 'server/src/modules/pulls/http/routes.ts', line, rule, severity, confidence: 'high', title, evidence: "import { db } from '../../../db/client.js';", why: 'w', fix: 'f' });
  for (const g of plan.groups) writeFileSync(g.findingsPath, JSON.stringify({ status: 'ok', findings:
    g.area === 'backend' ? [{ ...mk(1, 'http-imports-db', 'high', 'http ring imports db client'), skill: 'onion-architecture' }]
    : g.area === 'fastify-best-practices' ? [mk(2, 'module-level-db', 'medium', 'route uses module-level database handle')] : [] }));
  node(dir, 'finalize.mjs');
  const last = state(dir, 'last-run.json');
  assert.equal(last.counts.high + last.counts.medium, 1);
  assert.match(readFileSync(join(dir, '.claude/pr-self-review/report.md'), 'utf8'), /onion-architecture, fastify-best-practices/);
});

test('e2e: inline self-review-ignore hides a non-critical finding', (t) => {
  const { dir, git } = makeRepo({ 'reviewer-core/src/a.ts': 'export const a = 1;\n' });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFiles(dir, { 'reviewer-core/src/a.ts': "import { z } from 'zod';\n// self-review-ignore(loose-schema): legacy payload, tightened in M3\nexport const A = z.any();\n" });
  git('commit', '-qam', 'a');
  node(dir, 'prepare.mjs', '--base', 'main', '--deep');
  const plan = state(dir, 'run/plan.json');
  for (const g of plan.groups) writeFileSync(g.findingsPath, JSON.stringify({ status: 'ok', findings: g.area === 'zod'
    ? [{ file: 'reviewer-core/src/a.ts', line: 3, rule: 'loose-schema', severity: 'high', confidence: 'high', title: 'z.any', evidence: 'z.any()', why: 'w', fix: 'f' }] : [] }));
  assert.equal(node(dir, 'finalize.mjs').status, 0);
  assert.equal(state(dir, 'last-run.json').counts.high, 0);
  assert.match(readFileSync(join(dir, '.claude/pr-self-review/report.md'), 'utf8'), /Ignored inline/);
});
