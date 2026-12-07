// Run: node --test .claude/hooks/agent-guard.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { bashVerdict, redirectTargets, verdict } from './agent-guard.mjs';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'agent-guard-')));
after(() => rmSync(root, { recursive: true, force: true }));

const project = join(root, 'project');
const outside = join(root, 'outside');
const scratchRoot = join(root, 'claude-1000');
const scratch = join(scratchRoot, 'x', 'y', 'scratchpad');
const env = { projectDir: project, scratchRoot };

const file = (path, text = '') => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
for (const path of [
  'CLAUDE.md', 'server/src/app.ts', 'server/src/modules/pulls/routes.ts', 'server/test/a.test.ts',
  'server/vitest.config.ts', 'server/node_modules/pkg/index.ts', 'server/clones/repo/a.test.ts',
  'server/docs/README.md', 'docs/adr/0001-onion.md', 'client/package.json',
  'client/src/lib/architecture.test.ts', 'client/src/lib/shared-imports.test.ts', 'client/src/test/render.tsx',
]) file(join(project, path));
mkdirSync(outside, { recursive: true });
mkdirSync(scratch, { recursive: true });

const link = (target, path) => symlinkSync(target, join(project, path));
link(outside, 'server/test/out'); // symlinked parent leaving the project
link('../src/app.ts', 'server/test/to-source.test.ts'); // final component is a link to source
link(join(outside, 'missing.ts'), 'server/test/dangling.test.ts'); // dangling final component
link('../src/new-product.ts', 'server/test/dangling-in.test.ts');
link('../src/modules', 'server/test/modules');
link('../test/a.test.ts', 'server/src/alias.ts'); // a source-named link to a test
link('../../CLAUDE.md', 'server/docs/sneaky.md');
link('../../docs/adr/0001-onion.md', 'server/docs/adr-link.md');
link('loop.test.ts', 'server/test/loop.test.ts');
linkSync(join(project, 'server/src/modules/pulls/routes.ts'), join(scratch, 'hard.ts'));
symlinkSync(join(project, 'server/src/app.ts'), join(scratch, 'app-link.ts'));
symlinkSync(join(project, 'server/src'), join(scratch, 'src-link'));
symlinkSync(join(project, 'server/node_modules'), join(scratch, 'node_modules'));
mkdirSync(join(scratch, 'copy'), { recursive: true });
symlinkSync(join(project, 'server/src/app.ts'), join(scratch, 'copy', 'app.ts'));

/** True when refused: either with a reason or because the path cannot be resolved (the CLI refuses that too). */
const refused = (input) => {
  try {
    return verdict({ cwd: project, ...input }, env) !== null;
  } catch {
    return true;
  }
};
const call = (agent, tool, input, extra = {}) => ({ agent_type: agent, tool_name: tool, tool_input: input, ...extra });
const write = (agent, path, tool = 'Write', extra) =>
  call(agent, tool, tool === 'NotebookEdit' ? { notebook_path: path } : { file_path: path }, extra);
const bash = (agent, command, extra) => call(agent, 'Bash', { command }, extra);
const allows = (input) => assert.equal(verdict({ cwd: project, ...input }, env), null);
const denies = (input) => assert.ok(refused(input), `expected a refusal: ${JSON.stringify(input.tool_input)}`);

/** One test per row, so a failure names the case. */
const table = (title, rows, check) => {
  describe(title, () => {
    for (const row of rows) test(row, () => check(row));
  });
};

describe('implementer regression', () => {
  for (const command of ['git status', 'pnpm exec vitest run', 'echo x > server/src/app.ts', 'pnpm add zod', 'vitest -u']) {
    test(`allows ${command}`, () => allows(bash('implementer', command)));
  }
  for (const command of ['git commit -m x', 'gh pr view', 'pnpm db:migrate', 'docker compose down', 'bash -c "git push"']) {
    test(`refuses ${command}`, () => denies(bash('implementer', command)));
  }
  test('keeps its message', () => {
    assert.equal(bashVerdict('gh pr view'), 'gh is not allowed for the implementer');
    assert.match(bashVerdict('git push'), /the implementer works in the current tree/);
  });
  test('edits are not path-checked', () => allows(write('implementer', 'server/src/app.ts', 'Edit')));
});

describe('main session and other agents', () => {
  test('main session edits source', () => allows(write(undefined, 'server/src/app.ts', 'Edit')));
  test('main session runs any Bash', () => allows(bash(undefined, 'git push')));
  test('researcher is unchanged', () => allows(bash('researcher', 'git push')));
  test('main session needs no resolvable directories', () => {
    assert.equal(verdict({ tool_name: 'Edit', tool_input: { file_path: 'a' } }), null);
  });
});

const GUARDED = [
  'planner', 'implementer', 'test-writer', 'doc-writer', 'architecture-reviewer', 'plan-verifier',
  'brainstorm', 'security-reviewer',
];

const claudeDir = join(import.meta.dirname, '..');

describe('wiring', () => {
  test('the agent-guard command in settings.json routes every guarded agent to the hook', () => {
    const settings = JSON.parse(readFileSync(join(claudeDir, 'settings.json'), 'utf8'));
    const commands = settings.hooks.PreToolUse.flatMap((entry) => entry.hooks.map((hook) => hook.command))
      .filter((command) => command.includes('agent-guard.mjs'));
    assert.ok(commands.length >= 1, 'no agent-guard command in settings.json');
    for (const command of commands) {
      for (const agent of GUARDED) {
        assert.ok(command.includes(`*${agent}*`), `the case pattern does not list ${agent}`);
      }
    }
  });
});

/** `name`, `tools` and `disallowedTools` from the frontmatter of an agent file; both are written inline. */
const frontmatter = (path) => {
  const block = /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(path, 'utf8'))?.[1];
  assert.ok(block, `${path} has no frontmatter`);
  const value = (key) => new RegExp(`^${key}:[ \\t]*(.*)$`, 'm').exec(block)?.[1].trim() ?? '';
  return { name: value('name'), tools: value('tools'), disallowed: value('disallowedTools').split(',').map((tool) => tool.trim()) };
};

describe('agents whose frontmatter disallows Write and Bash', () => {
  const agentsDir = join(claudeDir, 'agents');
  const readOnly = readdirSync(agentsDir)
    .filter((entry) => entry.endsWith('.md') && entry !== 'README.md')
    .map((entry) => frontmatter(join(agentsDir, entry)))
    .filter(({ disallowed }) => disallowed.includes('Write') && disallowed.includes('Bash'));

  test('the frontmatter is read', () => {
    const names = readOnly.map(({ name }) => name);
    for (const agent of ['architecture-reviewer', 'plan-verifier', 'brainstorm', 'security-reviewer']) {
      assert.ok(names.includes(agent), `${agent} is not read-only by its frontmatter`);
    }
  });
  test('their tools line has no Bash, Write or Edit', () => {
    for (const agent of ['architecture-reviewer', 'plan-verifier', 'brainstorm', 'security-reviewer']) {
      const { tools } = readOnly.find(({ name }) => name === agent) ?? {};
      assert.ok(tools, `${agent} has no tools line`);
      for (const tool of ['Bash', 'Write', 'Edit']) {
        assert.ok(!tools.split(',').map((t) => t.trim()).includes(tool), `${agent} lists ${tool}`);
      }
    }
  });
  for (const { name } of readOnly) {
    test(`the hook refuses Write and Bash by ${name}`, () => {
      denies(write(name, join(scratch, 'f')));
      denies(bash(name, 'ls'));
    });
  }
});

describe('isolation', () => {
  for (const agent of GUARDED) {
    test(`${agent} with isolation is refused`, () => {
      const reason = verdict(call(undefined, 'Agent', { subagent_type: agent, isolation: 'worktree' }), env);
      assert.equal(reason, `${agent} must run in the current working tree and branch: call it without "isolation"`);
    });
    test(`${agent} without isolation is allowed`, () => allows(call(undefined, 'Task', { subagent_type: agent })));
  }
  test('researcher may use isolation', () =>
    allows(call(undefined, 'Agent', { subagent_type: 'researcher', isolation: 'worktree' })));
});

describe('read-only agents', () => {
  for (const agent of ['architecture-reviewer', 'plan-verifier', 'brainstorm', 'security-reviewer']) {
    for (const tool of ['Write', 'Edit', 'NotebookEdit']) {
      test(`${agent} may not ${tool}`, () => denies(write(agent, join(scratch, 'f'), tool)));
    }
    test(`${agent} may not run Bash`, () => denies(bash(agent, 'ls')));
    test(`${agent} may Read`, () => allows(call(agent, 'Read', { file_path: 'server/src/app.ts' })));
  }
});

table('test-writer may write', [
  'client/src/app/x/_components/A/A.test.tsx',
  'client/src/app/repos/[repoId]/page.test.tsx',
  'client/src/test/render.tsx',
  'server/test/a.it.test.ts',
  'server/test/new/deep/helper.ts',
  'server/src/modules/x/y.test.ts',
  'reviewer-core/test/a.ts',
  'reviewer-core/src/a.test.ts',
  'e2e/specs/08-x.flow.json',
  join(project, 'server/test/a.test.ts'),
  join(scratch, 'f'),
  join(scratch, 'copy/server/src/app.service.ts'),
], (path) => allows(write('test-writer', path)));

table('test-writer may not write', [
  'client/src/app/x/_components/A/A.tsx',
  'server/src/modules/pulls/routes.ts',
  'server/vitest.config.ts',
  'client/package.json',
  'e2e/run.ts',
  'e2e/specs/x.flow.json',
  '.claude/hooks/agent-guard.test.mjs',
  'client/src/lib/architecture.test.ts',
  'client/src/lib/shared-imports.test.ts',
  'client/src/lib/Architecture.test.ts',
  'client/src/test/../lib/architecture.test.ts',
  join(project, 'client/src/lib/shared-imports.test.ts'),
  '../outside/a.test.ts',
  join(outside, 'a.test.ts'),
  'server/test/../src/app.ts',
  'server/test/../../../outside/a.test.ts',
  'server/test/out/a.test.ts',
  'server/test/to-source.test.ts',
  'server/test/dangling.test.ts',
  'server/test/dangling-in.test.ts',
  'server/test/modules/pulls/routes.ts',
  // `..` after a link: lexically a test path, physically server/src/app.ts
  'server/test/modules/../app.ts',
  'server/src/alias.ts',
  'server/test/loop.test.ts',
  'server/test/a.test.ts/b.ts',
  'server/node_modules/pkg/index.test.ts',
  'server/test/node_modules/x.ts',
  'server/clones/repo/a.test.ts',
  '~/a.test.ts',
  ' server/test/a.test.ts',
  'server/test/a.test.ts\n',
  join(scratchRoot, 'x/y/notes.txt'),
  join(scratch, '../../../../outside/f'),
  join(scratch, 'app-link.ts'),
  join(scratch, 'src-link/app.ts'),
  join(scratch, 'src-link/new.ts'),
  join(scratch, 'node_modules/pkg/index.ts'),
  join(scratch, 'hard.ts'),
], (path) => denies(write('test-writer', path)));

describe('test-writer paths', () => {
  test('a relative path is taken from cwd', () => {
    allows(write('test-writer', 'a.test.ts', 'Edit', { cwd: join(project, 'server/test') }));
    denies(write('test-writer', 'app.ts', 'Edit', { cwd: join(project, 'server/src') }));
  });
  test('a relative path without cwd is refused', () => denies(write('test-writer', 'a.test.ts', 'Edit', { cwd: undefined })));
  test('NotebookEdit is checked through notebook_path', () => {
    denies(write('test-writer', 'server/src/a.ipynb', 'NotebookEdit'));
    allows(write('test-writer', join(scratch, 'a.ipynb'), 'NotebookEdit'));
  });
  for (const input of [{}, { file_path: '' }, { file_path: 7 }, { notebook_path: join(scratch, 'f') }]) {
    test(`Write with ${JSON.stringify(Object.keys(input))} ${String(input.file_path)} is refused`, () =>
      denies(call('test-writer', 'Write', input)));
  }
  test('a project inside a scratchpad keeps the project rules', () => {
    const inner = { projectDir: join(scratch, 'trial'), scratchRoot };
    const input = { ...write('test-writer', 'server/src/app.ts'), cwd: inner.projectDir };
    assert.notEqual(verdict(input, inner), null);
    assert.notEqual(verdict({ ...bash('test-writer', `rm -r ${scratch}`), cwd: inner.projectDir }, inner), null);
  });
});

table('doc-writer may write', [
  'README.md', 'TESTING.md', 'server/docs/new-topic.md', 'server/docs/README.md', 'docs/adr/0003-x.md',
  'client/specs/feature.md', 'server/src/modules/repo-intel/README.md', 'client/src/vendor/ui/README.md',
], (path) => allows(write('doc-writer', path)));

table('doc-writer may not write', [
  'server/insights.md', 'CLAUDE.md', 'client/CLAUDE.md', 'server/docs/CLAUDE.md', 'server/docs/insights.md',
  'server/specs/AGENTS.md', 'docs/agent-prompts/x.md', 'docs/homework/x.md', 'docs/plans/x.md',
  'docs/skill-examples/x.md', '.claude/agents/README.md', 'e2e/specs/01-app-boot.flow.json', 'server/src/app.ts',
  'server/docs/../src/app.ts', 'server/docs/sneaky.md', '../outside/README.md', join(scratch, 'notes.md'),
], (path) => denies(write('doc-writer', path)));

describe('doc-writer tools', () => {
  test('may not overwrite an ADR', () => denies(write('doc-writer', 'docs/adr/0001-onion.md')));
  test('may not overwrite an ADR through a link', () => denies(write('doc-writer', 'server/docs/adr-link.md')));
  test('may Edit an ADR', () => allows(write('doc-writer', 'docs/adr/0001-onion.md', 'Edit')));
  test('may not run Bash', () => denies(bash('doc-writer', 'ls')));
  test('may not use NotebookEdit', () => denies(write('doc-writer', 'server/docs/a.md', 'NotebookEdit')));
  test('needs a path', () => denies(call('doc-writer', 'Edit', {})));
});

const S = scratch;
table('test-writer Bash allows', [
  'pnpm test src/x.test.tsx',
  'pnpm exec vitest run test/a.test.ts',
  "pnpm exec vitest run --exclude '**/*.it.test.ts'",
  'npm test', 'npm run typecheck', 'pnpm typecheck', 'pnpm arch:check', 'pnpm -C server test', './scripts/e2e.sh',
  'git status', 'git diff -- server/test', `git diff --output=${scratch}/d`, 'grep -rn "vitest" server/test', 'cat server/package.json',
  'grep drizzle-kit server/package.json', 'sed -n 1,20p server/src/app.ts', 'ls -u',
  'pnpm test 2>&1 | tail -20', 'pnpm test >/dev/null 2>&1', 'pnpm test &>/dev/null', 'echo x >&2',
  `echo x > ${S}/f`, `pnpm test > "${S}/log.txt" 2>&1`, 'echo x > server/test/gen.ts', "echo 'a > server/src/app.ts'",
  'echo "x -> y"', 'ls # > server/src/app.ts', `mkdir -p ${S}/copy/client`, 'cp server/src/app.ts /dev/null',
  `rsync -a --exclude node_modules --exclude .next --exclude clones --exclude '.env*' client/ ${S}/client/`,
  `ln -s ${project}/server/node_modules ${S}/copy/node_modules`, `cp server/src/app.ts ${S}/copy/app.service.ts`,
  `rm -f ${S}/copy/old.ts`, `cat <<'EOF' > ${S}/f\ndon't > server/src/app.ts\nEOF`, `timeout 60 cp a ${S}/b`,
  `find server/test -name '*.ts' -exec grep -l x {} +`,
], (command) => allows(bash('test-writer', command)));

table('test-writer Bash refuses', [
  // shared with the implementer
  'git stash', 'git diff --output=server/src/app.ts', 'git log --output server/src/app.ts', 'git commit -m x', 'gh pr view', 'pnpm db:migrate', 'docker compose down', 'bash -c "git push"',
  'pnpm exec git push', './scripts/dev.sh',
  // dependencies, generators, baselines
  'pnpm add -D @testing-library/user-event', 'npm install', 'npm i', 'npm ci', 'yarn', 'yarn add x', 'pnpm remove x',
  'pnpm up', 'npm uninstall x', 'pnpm -C client add x', 'pnpm --reporter silent add x', 'corepack pnpm add x',
  'timeout 60 pnpm install', 'npx -y cowsay', 'npx --yes cowsay', 'pnpm dlx cowsay', 'pnpx cowsay',
  'npm exec --yes cowsay', 'bash -c "pnpm add x"', "eval 'npm install'", 'cd client && pnpm add x',
  'echo "$(pnpm add x)"', 'pnpm arch:baseline', 'depcruise src --output-type baseline', 'pnpm db:generate',
  'yarn db:seed', 'drizzle-kit generate', 'npx drizzle-kit check', 'pnpm exec drizzle-kit generate',
  // snapshot updates
  'vitest -u', 'vitest run --update', 'pnpm test -u', 'pnpm test -- --update', 'npm test -- -u',
  'pnpm exec vitest run -u', 'npx vitest run --update=true', 'pnpm vitest -wu', 'pnpm --silent vitest run -u',
  'node node_modules/vitest/vitest.mjs run -u', 'bash -c "pnpm exec vitest -u"', 'CI=1 pnpm run test -u',
  // in-place edits
  'sed -i s/a/b/ server/src/app.ts', 'sed -ni.bak p server/src/app.ts', 'sed --in-place s/a/b/ x',
  `sed -i s/a/b/ ${S}/f`, 'perl -pi -e s/a/b/ server/src/app.ts', 'pnpm exec sed -i s/a/b/ x',
  // redirections
  'echo x > server/src/app.ts', 'echo x >> server/src/app.ts', 'echo x>server/src/app.ts',
  'echo x 2>server/src/app.ts', 'echo x &> server/src/app.ts', 'echo x >| server/src/app.ts',
  'echo x >& server/src/app.ts', 'cat <> server/src/app.ts', '> server/src/app.ts', '>server/src/app.ts echo x',
  '(echo x) > server/src/app.ts', '{ echo x; } > server/src/app.ts', 'echo x > "server/src/app.ts"',
  'echo x > server/test/../src/app.ts', 'echo x > server/test/to-source.test.ts', `echo x > ${S}/app-link.ts`,
  `echo x > ${S}/hard.ts`, 'echo x > $OUT', 'echo x > "$HOME/a.test.ts"', 'echo x > $(echo server/test/a.ts)',
  'echo x > `echo f`', 'echo x > server/test/{a,b}.ts', 'echo x > client/src/[l]ib/architecture.test.ts',
  'echo x > ~/a', 'echo x >', 'echo x > client/src/lib/architecture.test.ts', 'echo "$(echo x > server/src/app.ts)"',
  'echo $(echo x > server/src/app.ts)', "echo $'a\\'' > server/src/app.ts", 'ls # it\'s\necho x > server/src/app.ts',
  `cat <<EOF > ${S}/f\ndon't\nEOF\necho x > server/src/app.ts`, 'cat <<EOF\n$(rm server/src/app.ts)\nEOF',
  'echo $((1<<2))\necho x > server/src/app.ts', "bash <<'EOF'\necho x > server/src/app.ts\nEOF",
  "sh <<< 'rm server/src/app.ts'", 'bash -c "echo x > server/src/app.ts"', "eval 'rm server/src/app.ts'",
  'tee >(cat > server/src/app.ts)',
  // writing programs
  'cp a server/src/app.ts', 'cp a server/src/app.ts 2>/dev/null', 'cp -t server/src a', 'cp --target-directory=server/src a',
  `cp -l server/src/app.ts ${S}/h`, `cp x/app.ts ${S}/copy`, `mv server/src/app.ts ${S}/app.ts`, 'mv a server/src/b.ts',
  'rm server/src/app.ts', 'rm -f client/src/lib/shared-imports.test.ts', 'rm -r server/src', 'rm server/src/alias.ts',
  'rm -- server/src/app.ts', 'unlink server/src/app.ts', 'touch server/src/new.ts', 'truncate -s 0 server/src/app.ts',
  'mkdir server/src/new', 'tee server/src/app.ts', 'echo x | tee -a server/src/app.ts', '/bin/rm server/src/app.ts',
  '\\rm server/src/app.ts', 'rm server/test/*', `ln server/src/app.ts ${S}/h`, 'ln -s ../x server/src/l',
  'ln -s /etc/app.ts', 'install -m 644 a server/src/app.ts', 'install -d server/src/new', 'rsync -a a/ server/src/',
  'rsync a server/src/ --exclude x', `rsync -a --remove-source-files server/src/ ${S}/s/`,
  `rsync -a --log-file=server/src/app.ts client/ ${S}/c/`, 'dd if=/dev/zero of=server/src/app.ts',
  'echo a | xargs rm', 'find server/src -delete', 'find server/src -name a -exec rm {} \;',
  'npx rimraf; pnpm exec rm server/src/app.ts', 'if true; then rm server/src/app.ts; fi',
], (command) => denies(bash('test-writer', command)));

describe('redirectTargets', () => {
  test('collects output targets only', () => {
    assert.deepEqual(redirectTargets('a > one 2>> "t w o" < in >/dev/null 2>&1 >&2 <<< s'), ['one', 't w o']);
  });
  test('ignores quoted and commented operators', () => {
    assert.deepEqual(redirectTargets(`echo '>' "a>b" \\> c # > d`), []);
  });
});

describe('CLI', () => {
  const hook = join(import.meta.dirname, 'agent-guard.mjs');
  const run = (input) =>
    spawnSync(process.execPath, [hook], { input, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: project } });
  const json = (agent, path) => JSON.stringify({ ...write(agent, path), cwd: project });

  test('a refusal exits 2 and says why', () => {
    const result = run(json('test-writer', 'server/src/app.ts'));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /agent-guard: test-writer may write only/);
  });
  test('an allowed call exits 0', () => assert.equal(run(json('test-writer', 'server/test/a.test.ts')).status, 0));
  test('the real scratch root is used', () => {
    const path = `${realpathSync(tmpdir())}/claude-${process.getuid()}/p/s/scratchpad/f`;
    assert.equal(run(json('test-writer', path)).status, 0);
  });
  test('an unresolvable path exits 2', () => {
    const result = run(json('test-writer', 'server/test/loop.test.ts'));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /agent-guard/);
  });
  test('invalid JSON exits 2', () => {
    const result = run('{');
    assert.equal(result.status, 2);
    assert.match(result.stderr, /agent-guard failed/);
  });
});
