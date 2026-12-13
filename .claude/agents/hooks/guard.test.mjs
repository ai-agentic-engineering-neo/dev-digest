import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, decide } from './guard.mjs';

const ROOT = '/repo';
const write = (file_path) => ({ tool_name: 'Write', tool_input: { file_path } });
const edit = (file_path) => ({ tool_name: 'Edit', tool_input: { file_path } });
const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const allowed = (role, input) => assert.equal(decide(role, input, ROOT), null, JSON.stringify(input));
const denied = (role, input) => assert.notEqual(decide(role, input, ROOT), null, JSON.stringify(input));

test('spec-creator writes only package specs and their index', () => {
  allowed('spec-creator', write('/repo/server/specs/M3-cost.md'));
  allowed('spec-creator', write('client/specs/README.md'));
  allowed('spec-creator', edit('/repo/reviewer-core/specs/M2-skills.md'));
  allowed('spec-creator', write('/repo/.claude/worktrees/feat-x/client/specs/M4-x.md'));
  denied('spec-creator', write('/repo/server/specs/_template.md'));
  denied('spec-creator', edit('/repo/client/specs/_template.md'));
  denied('spec-creator', write('/repo/e2e/specs/README.md'));
  denied('spec-creator', write('/repo/docs/plans/cost-badge.md'));
  denied('spec-creator', write('/repo/server/specs/nested/M3-x.md'));
  denied('spec-creator', write('/repo/server/src/modules/x/service.ts'));
  denied('spec-creator', write('/repo/docs/design/x.md'));
  denied('spec-creator', write('/elsewhere/notes.md'));
});

test('implementation-planner writes only plans, never specs', () => {
  allowed('implementation-planner', write('/repo/docs/plans/cost-badge.md'));
  allowed('implementation-planner', write('/repo/.claude/worktrees/feat-x/docs/plans/cost-badge.md'));
  denied('implementation-planner', write('/repo/server/specs/M3-cost.md'));
  denied('implementation-planner', edit('/repo/client/specs/README.md'));
  denied('implementation-planner', write('/repo/server/src/modules/x/service.ts'));
  denied('implementation-planner', write('/elsewhere/notes.md'));
});

for (const role of ['spec-creator', 'implementation-planner']) {
  test(`${role} shell stays read-only`, () => {
    allowed(role, bash('git log --oneline -5 2>/dev/null'));
    allowed(role, bash('git grep -h "Spec ID: SPEC-" -- \'*/specs/*.md\''));
    allowed(role, bash('grep -rn "wrapUntrusted" server/src >/dev/null && echo found'));
    allowed(role, bash('grep -ln "routes" server/src/modules'));
    denied(role, bash('cat a > server/specs/x.md'));
    denied(role, bash('pnpm install'));
    denied(role, bash('rm -rf server/src'));
    denied(role, bash('cd server && ln -s a b'));
    denied(role, bash('git commit -m x'));
  });
}

test('implementer is kept out of protected paths', () => {
  allowed('implementer', write('/repo/server/src/modules/x/service.ts'));
  allowed('implementer', write('/repo/server/src/vendor/shared/contracts/x.ts'));
  allowed('implementer', write('/repo/server/.env.example'));
  denied('implementer', write('/repo/server/src/db/migrations/0018_x.sql'));
  denied('implementer', write('/repo/server/.env'));
  denied('implementer', write('/repo/client/src/vendor/ui/nav.ts'));
  denied('implementer', write('/repo/docs/plans/cost-badge.md'));
  denied('implementer', write('/repo/.claude/settings.json'));
});

test('test-writer writes only tests, helpers and e2e flows', () => {
  for (const p of [
    'server/test/x.test.ts',
    'server/test/x.it.test.ts',
    'server/test/helpers/pg.ts',
    'reviewer-core/test/run.test.ts',
    'client/src/app/skills/_components/SkillCard/SkillCard.test.tsx',
    'client/src/lib/relative-time.test.ts',
    'client/src/test/render.tsx',
    'e2e/specs/09-conventions.flow.json',
    '/repo/.claude/worktrees/x/server/test/a.test.ts',
  ]) allowed('test-writer', write(p));
  for (const p of [
    'server/src/modules/x/service.ts',
    'server/src/adapters/mocks.ts',
    'server/src/db/seed.ts',
    'client/src/app/x/X.tsx',
    'client/src/vendor/ui/primitives/x.test.tsx',
    'client/vitest.config.ts',
    'e2e/run.ts',
    'e2e/specs/README.md',
    'server/.env',
    '.claude/agents/x.md',
  ]) denied('test-writer', write(p));
});

test('test-writer shell runs tests but changes nothing else', () => {
  allowed('test-writer', bash('cd server && pnpm exec vitest run test/x.test.ts'));
  allowed('test-writer', bash('cd client && pnpm test'));
  allowed('test-writer', bash('./scripts/e2e.sh'));
  denied('test-writer', bash('cd server && pnpm db:generate'));
  denied('test-writer', bash('pnpm add -D msw'));
  denied('test-writer', bash('cat a > server/src/x.ts'));
  denied('test-writer', bash('sed -i s/a/b/ server/src/x.ts'));
});

test('reviewers write nothing', () => {
  for (const role of ['architecture-reviewer', 'security-reviewer', 'plan-verifier']) {
    denied(role, write('/repo/server/src/x.ts'));
    denied(role, write('/repo/docs/plans/x.md'));
    denied(role, edit('/repo/client/src/app/x/X.tsx'));
  }
});

test('architecture-reviewer runs mechanical checks only', () => {
  const role = 'architecture-reviewer';
  allowed(role, bash('git diff --name-status origin/main...HEAD'));
  allowed(role, bash('cd server && pnpm deps:validate'));
  allowed(role, bash('diff -r server/src/vendor/shared client/src/vendor/shared'));
  allowed(role, bash('git grep -ln "container" -- server/src/modules'));
  denied(role, bash('cd server && pnpm exec vitest run'));
  denied(role, bash('rm -rf x'));
  denied(role, bash('echo x > a.md'));
});

test('security-reviewer reads and greps, runs no scripts', () => {
  const role = 'security-reviewer';
  allowed(role, bash('git diff origin/main...HEAD -- server/src'));
  allowed(role, bash('git grep -n "dangerouslySetInnerHTML" -- client/src'));
  denied(role, bash('cd server && pnpm test'));
  denied(role, bash('cat server/.env'));
  denied(role, bash('echo x > a.md'));
});

test('plan-verifier runs tests, typecheck and lint, not builds or the DB', () => {
  const role = 'plan-verifier';
  allowed(role, bash('cd server && pnpm exec vitest run test/x.test.ts'));
  allowed(role, bash('cd client && pnpm typecheck && pnpm lint'));
  allowed(role, bash('cd reviewer-core && npm run typecheck'));
  denied(role, bash('cd client && pnpm build'));
  denied(role, bash('pnpm install'));
  denied(role, bash('pnpm db:migrate'));
  denied(role, bash('git log | tee a.md'));
});

test('doc-writer writes docs, READMEs and ADRs only', () => {
  for (const p of [
    'docs/architecture.md',
    'docs/README.md',
    'docs/decisions/README.md',
    'docs/decisions/0001-onion-architecture.md',
    'server/docs/architecture.md',
    'client/README.md',
    'server/src/modules/repo-intel/README.md',
    'TESTING.md',
  ]) allowed('doc-writer', write(p));
  for (const p of [
    'AGENTS.md',
    'server/AGENTS.md',
    'server/CLAUDE.md',
    'client/INSIGHTS.md',
    'server/specs/M2-skills.md',
    'server/specs/README.md',
    'docs/plans/x.md',
    'docs/agent-prompts/review.md',
    'docs/decisions/onion.md',
    'docs/decisions/1-onion.md',
    'client/src/vendor/ui/README.md',
    'server/src/modules/x/service.ts',
  ]) denied('doc-writer', write(p));
  allowed('doc-writer', bash('git log --oneline -5'));
  denied('doc-writer', bash('echo x > docs/a.md'));
});

test('dangerous commands are denied for every role', () => {
  allowed('implementer', bash('cd server && pnpm typecheck && pnpm deps:validate'));
  allowed('implementer', bash('gh pr view 9'));
  allowed('implementer', bash('git diff --stat'));
  for (const role of Object.keys(ROLES)) {
    denied(role, bash('cat server/.env'));
    denied(role, bash('git commit -m wip'));
    denied(role, bash('gh pr create --fill'));
    denied(role, bash('docker compose down -v'));
    denied(role, write('/repo/client/.env'));
  }
});

test('unknown role and unparsable tool input are denied', () => {
  denied('reviewer', write('/repo/server/specs/M3-x.md'));
  denied('planner', write('/repo/docs/plans/x.md'));
  denied('implementer', { tool_name: 'Write', tool_input: {} });
});

test('mcp-server specs, tests and docs are writable by their roles', () => {
  allowed('spec-creator', write('/repo/mcp-server/specs/M5-x.md'));
  denied('spec-creator', write('/repo/mcp-server/specs/_template.md'));
  allowed('test-writer', write('/repo/mcp-server/test/x.test.ts'));
  denied('test-writer', write('/repo/mcp-server/src/x.ts'));
  allowed('doc-writer', write('/repo/mcp-server/README.md'));
  allowed('doc-writer', write('/repo/mcp-server/docs/architecture.md'));
});

test('scripts/check.sh is allowed to the roles that run checks', () => {
  for (const role of ['implementer', 'test-writer', 'plan-verifier']) {
    allowed(role, bash('scripts/check.sh contracts'));
    allowed(role, bash('scripts/check.sh server typecheck deps test -- test/blast-domain.test.ts'));
    allowed(role, bash('scripts/check.sh client test -- BlastRadius OverviewTab'));
  }
  denied('plan-verifier', bash('cd client && pnpm build'));
});
