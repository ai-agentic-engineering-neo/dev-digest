// Run: node --test .claude/agents/hooks/hooks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkCommand } from './planner-readonly-bash.mjs';
import { checkBash, checkFile, check } from './implementer-guard.mjs';
import { parsePorcelain, packagesToCheck, preloadedSkills, loadedSkills, missingSkills } from './implementer-stop-check.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const routing = JSON.parse(readFileSync(join(ROOT, '.claude/skills/pr-self-review/routing.json'), 'utf8'));

// ── planner-readonly-bash ───────────────────────────────────────────────────
test('planner: read-only commands pass', () => {
  for (const cmd of [
    'git log -S rollupSeverities --oneline',
    'git show e07efea --stat',
    'git -C server log --oneline -- src/modules/pulls | head -20',
    'git diff origin/main...HEAD --name-only',
    'git branch --show-current',
    'diff server/src/vendor/shared/contracts/trace.ts client/src/vendor/shared/contracts/trace.ts',
    'ls server/src/modules && cat server/package.json | jq .scripts',
    "grep -rn 'AgentStats' server/src 2>/dev/null",
    'git log --oneline 2>&1 | head -5',
    'find client/src -name "*.test.tsx" -not -path "*/node_modules/*"',
    'gh pr view 11',
    'cd server && git status',
  ]) assert.equal(checkCommand(cmd), null, cmd);
});

test('planner: writing or unknown commands are blocked', () => {
  for (const cmd of [
    'git commit -m x',
    'git checkout main',
    'git branch new-feature',
    'git -c core.pager=sh log',
    'git diff --output=/tmp/x',
    'echo hi > notes.md',
    'cat a >> b',
    'ls $(rm -rf x)',
    'ls `whoami`',
    'rm -rf node_modules',
    'find . -name x -delete',
    'find . -exec rm {} ;',
    'sed -i s/a/b/ file',
    'pnpm install',
    'node -e "1"',
    'sort -o out.txt in.txt',
    'sleep 5 &',
    'gh pr create',
    'FOO=1 ls',
    'tee out.txt',
  ]) assert.notEqual(checkCommand(cmd), null, cmd);
});

// ── implementer-guard ───────────────────────────────────────────────────────
const P = '/repo';
test('implementer: normal build/test commands pass', () => {
  for (const cmd of [
    'cd server && pnpm typecheck && pnpm exec vitest run --exclude "**/*.it.test.ts"',
    'cd server && pnpm lint:arch',
    'cd server && pnpm db:generate',
    'cd client && pnpm test',
    'cd reviewer-core && npm test',
    'cd server && pnpm add zod-to-json-schema',
    'git status && git diff',
    'git add server/src/modules/agent-stats',
    'docker ps',
    'rm client/src/old.ts',
    'diff server/src/vendor/shared/contracts/a.ts client/src/vendor/shared/contracts/a.ts',
    'gh pr view',
  ]) assert.equal(checkBash(cmd, { cwd: P, projectDir: P }), null, cmd);
});

test('implementer: forbidden commands are blocked', () => {
  for (const cmd of [
    'git commit -m "feat: x"',
    'git "push" origin HEAD',
    'git -C server reset --hard',
    'git stash',
    'git checkout -- file.ts',
    'git branch -D old',
    'gh pr create --fill',
    'gh api repos/x/y/pulls -X POST',
    'docker compose down -v',
    'docker compose down',
    'docker volume rm devdigest_pgdata',
    'cd server && pnpm db:migrate',
    'pnpm run db:seed',
    'npx drizzle-kit push',
    'rm -rf client/.next',
    'pnpm add lodash',
    "echo 'x' > server/src/db/migrations/0009_x.sql",
    'sed -i s/a/b/ .claude/settings.json',
    'cat server/.env',
  ]) assert.notEqual(checkBash(cmd, { cwd: P, projectDir: P }), null, cmd);
});

test('implementer: install allowed when cwd is a package', () => {
  assert.equal(checkBash('pnpm add zod', { cwd: '/repo/server', projectDir: P }), null);
});

test('implementer: protected files', () => {
  const blocked = [
    'server/src/db/migrations/0010_x.sql',
    'server/src/db/migrations/meta/_journal.json',
    '.claude/settings.json',
    '.claude/agents/implementer.md',
    'server/.env',
    'server/.env.local',
    'client/pnpm-lock.yaml',
    'server/INSIGHTS.md',
    'CLAUDE.md',
    '/etc/hosts',
  ];
  for (const f of blocked) assert.notEqual(checkFile('Edit', f.startsWith('/') ? f : `${P}/${f}`, P), null, f);
  for (const f of ['server/src/modules/x/service.ts', 'client/src/app/page.tsx', 'server/.env.example', 'server/specs/M4.md']) {
    assert.equal(checkFile('Write', `${P}/${f}`, P), null, f);
  }
  assert.notEqual(check({ tool_name: 'Read', tool_input: { file_path: `${P}/server/.env` } }, P), null);
  assert.equal(check({ tool_name: 'Read', tool_input: { file_path: `${P}/server/src/app.ts` } }, P), null);
});

// ── implementer-stop-check ──────────────────────────────────────────────────
test('stop-check: porcelain parsing drops deletions and rename sources', () => {
  const out = ' M server/src/a.ts\0?? client/src/b.tsx\0 D server/src/gone.ts\0R  server/src/new.ts\0server/src/old.ts\0';
  assert.deepEqual(parsePorcelain(out), ['server/src/a.ts', 'client/src/b.tsx', 'server/src/new.ts']);
});

test('stop-check: packages to typecheck, with alias ripple', () => {
  assert.deepEqual(packagesToCheck(['server/src/vendor/shared/contracts/x.ts', 'docs/a.md']), ['reviewer-core', 'server']);
  assert.deepEqual(packagesToCheck(['reviewer-core/src/run.ts']), ['reviewer-core', 'server']);
  assert.deepEqual(packagesToCheck(['client/messages/en/agents.json', 'client/src/x.tsx']), ['client']);
  assert.deepEqual(packagesToCheck(['.claude/agents/planner.md', 'server/README.md']), []);
});

test('stop-check: preloaded skills come from the real implementer.md', () => {
  assert.deepEqual(preloadedSkills(readFileSync(join(HERE, '..', 'implementer.md'), 'utf8')), ['onion-architecture', 'frontend-ui-architecture', 'zod']);
  assert.deepEqual(preloadedSkills('---\nname: x\nskills:\n  - a\n  - b\n---\nbody'), ['a', 'b']);
});

test('stop-check: Skill tool calls are read from the transcript', () => {
  const jsonl = [
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Skill', input: { skill: 'drizzle-orm-patterns' } }] } }),
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'x' } }] } }),
    '{"partial":',
  ].join('\n');
  assert.deepEqual([...loadedSkills(jsonl)], ['drizzle-orm-patterns']);
});

test('stop-check: missing skills follow routing.json, security excluded', () => {
  const have = new Set(['onion-architecture', 'frontend-ui-architecture', 'zod']);
  const read = () => '';
  const missing = missingSkills(
    ['server/src/modules/agent-stats/repository.ts', 'server/src/modules/agent-stats/routes.ts', 'client/src/app/agents/page.tsx', 'docs/x.md'],
    routing, have, read,
  );
  assert.deepEqual(missing['server/src/modules/agent-stats/repository.ts'], ['drizzle-orm-patterns']);
  assert.deepEqual(missing['server/src/modules/agent-stats/routes.ts'], ['fastify-best-practices']);
  assert.deepEqual(missing['client/src/app/agents/page.tsx'].sort(), ['next-best-practices', 'react-best-practices']);
  assert.equal(missing['docs/x.md'], undefined);
  for (const skills of Object.values(missing)) assert.ok(!skills.includes('security'));
  const all = new Set([...have, 'drizzle-orm-patterns', 'fastify-best-practices', 'next-best-practices', 'react-best-practices']);
  assert.deepEqual(missingSkills(['server/src/modules/agent-stats/routes.ts'], routing, all, read), {});
});

// ── end-to-end through stdin, as Claude Code calls the hooks ────────────────
function runHook(script, input, env = {}) {
  return spawnSync('node', [join(HERE, script)], { input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, ...env } });
}

test('hooks: exit codes over stdin', () => {
  assert.equal(runHook('planner-readonly-bash.mjs', { tool_name: 'Bash', tool_input: { command: 'git log -1' } }).status, 0);
  const blocked = runHook('planner-readonly-bash.mjs', { tool_name: 'Bash', tool_input: { command: 'git push' } });
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /read-only/);
  const env = { CLAUDE_PROJECT_DIR: ROOT };
  assert.equal(runHook('implementer-guard.mjs', { tool_name: 'Bash', tool_input: { command: 'git status' }, cwd: ROOT }, env).status, 0);
  assert.equal(runHook('implementer-guard.mjs', { tool_name: 'Bash', tool_input: { command: 'git commit -m x' }, cwd: ROOT }, env).status, 2);
  assert.equal(runHook('implementer-guard.mjs', { tool_name: 'Edit', tool_input: { file_path: join(ROOT, '.claude/settings.json') } }, env).status, 2);
});
