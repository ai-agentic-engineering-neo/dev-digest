#!/usr/bin/env node
// PreToolUse guard for the project subagents, wired from their frontmatter:
// `node guard.mjs <role>`. It enforces in code what the agents' prompts state:
// which paths each role may write and which shell commands it may not run.
// An unknown role or input it cannot parse is denied.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ---- Shell rules -----------------------------------------------------------

/** Start of a command: line start, after `;`, `&`, `|`, `(`, a backtick, or a prefix like `sudo`. */
const CMD = String.raw`(?:^|[;&|(\x60]\s*|\b(?:sudo|xargs|exec|then|do)\s+)`;

/** Commands no role may run. */
const BASH_DENY = [
  [/(^|[\s'"=/<])\.env(\.(?!example\b)[\w-]+)?(?=$|[\s'";|&)<>])/, 'reads or touches a .env file with real keys'],
  [/secrets\.json/, 'touches ~/.devdigest/secrets.json'],
  [/\bdocker(-|\s+)compose\b[^;&|]*\bdown\b[^;&|]*(\s-v\b|\s--volumes\b)/, '`docker compose down -v` deletes the dev database'],
  [/\bgit\s+(-C\s+\S+\s+)?(commit|push|reset|rebase|merge|cherry-pick|revert|checkout|switch|stash|clean|restore|tag|worktree|am|apply)\b/, 'git state changes (commit, push, branch switch, reset, …) are left to the main session'],
  [/\bgh\s+(pr|issue|release|repo)\s+(create|merge|close|reopen|edit|comment|review|ready|delete)\b/, 'GitHub writes are left to the main session (and PRs to /pr-self-review)'],
  [/\bgh\s+api\b[^;&|]*(-X|--method)\s*(POST|PUT|PATCH|DELETE)\b/i, 'GitHub writes are left to the main session'],
  [/\b(curl|wget)\b/, 'network fetches are not part of this agent'],
];

/** Shell writes, for roles that change files only through Write/Edit (or not at all). */
function noShellWrites(role) {
  const reason = `the ${role} does not change files from the shell`;
  return [
    [/(^|[^0-9&>])>{1,2}\s*(?!&|\/dev\/null\b)\S/, `${reason} (redirect)`],
    [new RegExp(`${CMD}(tee|rm|rmdir|mv|cp|mkdir|touch|chmod|chown|ln|npx)\\b`), reason],
    [/\bsed\s+(-[a-zA-Z]*i|--in-place)|\bperl\s+-[a-zA-Z]*i/, `${reason} (in-place edit)`],
  ];
}

const pm = (verbs) => new RegExp(`\\b(npm|pnpm|yarn)\\s+(${verbs})\\b`);

/** Read-only roles: no installs, scripts, builds or tests. `pnpm deps:validate` stays allowed. */
const NO_SCRIPTS = [[pm(String.raw`i|install|ci|add|remove|rm|update|run|exec|dlx|db:\S+|test|build`), 'this role does not install, build or run project scripts']];

/** Test runners may run tests, typecheck and lint, but not install, build or touch the DB. */
const NO_BUILD_OR_DB = [
  [pm(String.raw`i|install|ci|add|remove|rm|update|dlx|db:\S+|build`), 'installs, builds and DB scripts are not part of verification'],
  [/\brun\s+build\b/, 'builds are not part of verification'],
];

/** The test-writer may install and run tests, but not change dependencies, build or touch the DB. */
const NO_DEPS_BUILD_OR_DB = [[pm(String.raw`add|remove|rm|update|dlx|db:\S+|build`), 'dependency changes, builds and DB scripts (db:generate writes a migration) are not part of writing tests']];

// ---- Path rules ------------------------------------------------------------

const SECRET_FILE = /(^|\/)\.env(\.(?!example$)[^/]+)?$/;
/** Feature specs (and the specs/README.md index); e2e/specs holds browser flows, not specs. */
const SPEC_FILE = /^(server|client|reviewer-core|mcp-server)\/specs\/(?!_template\.md$)[^/]+\.md$/;
const PLAN_FILE = /^docs\/plans\/[^/]+\.md$/;

const IMPLEMENTER_DENY = [
  [/^server\/src\/db\/migrations\//, 'applied migrations are never edited; change server/src/db/schema/ and run `pnpm db:generate`'],
  [/^server\/clones\//, 'server/clones/ holds runtime checkouts, not source'],
  [/^client\/src\/vendor\/ui\//, 'client/src/vendor/ui is vendored; report the needed change instead'],
  [/^\.claude\//, 'agent, skill and hook config is not part of a feature'],
  [/^\.github\//, 'CI config is not changed by the implementer; list it under follow-ups'],
  [/^docs\/plans\//, 'the plan belongs to the implementation-planner; report deviations instead of editing it'],
  [/(^|\/)CLAUDE\.md$/, 'CLAUDE.md is a symlink; AGENTS.md changes are not part of a feature'],
];

const TEST_FILE = [
  /^server\/test\//,
  /^reviewer-core\/test\//,
  /^mcp-server\/test\//,
  /^agent-runner\/src\/.*\.test\.ts$/,
  /^client\/src\/(?!vendor\/).*\.test\.tsx?$/,
  /^client\/src\/test\//,
  /^e2e\/specs\/\d{2}-[a-z0-9-]+\.flow\.json$/,
];

const DOC_FILE = [
  /^README\.md$/,
  /^TESTING\.md$/,
  /^docs\/(?!plans\/|agent-prompts\/).+\.md$/,
  /^(server|client|reviewer-core|mcp-server|e2e|agent-runner)\/README\.md$/,
  /^(server|client|reviewer-core|mcp-server|e2e|agent-runner)\/docs\/.+\.md$/,
  /^server\/src\/modules\/[^/]+\/README\.md$/,
];
const ADR_FILE = /^docs\/decisions\/(README|\d{4}-[a-z0-9-]+)\.md$/;

/** Who owns the files the doc-writer may not write. */
const DOC_OWNERS = [
  [/(^|\/)specs\//, 'specs belong to the spec-creator'],
  [/(^|\/)INSIGHTS\.md$/, 'INSIGHTS.md is written through the engineering-insights skill; propose the entry'],
  [/(^|\/)(AGENTS|CLAUDE)\.md$/, 'AGENTS.md is a map (CLAUDE.md a symlink to it); propose the line in the report'],
  [/^docs\/plans\//, 'plans belong to the implementation-planner'],
  [/^docs\/agent-prompts\//, 'docs/agent-prompts is mirrored by server/src/db/seed-prompts.ts'],
];

const allowOnly = (patterns, deny) => (rel) => (patterns.some((re) => re.test(rel)) ? null : deny(rel));
const readOnly = (role) => () => `the ${role} is read-only`;

// ---- Roles -----------------------------------------------------------------

/** Per role: `paths(rel)` → null to allow or a reason; `bash` → [RegExp, reason] rules that deny. */
export const ROLES = {
  'spec-creator': {
    paths: allowOnly([SPEC_FILE], (rel) => `the spec-creator writes only <package>/specs/*.md (server, client, reviewer-core, mcp-server), not ${rel}`),
    bash: [...BASH_DENY, ...noShellWrites('spec-creator'), ...NO_SCRIPTS],
  },
  'implementation-planner': {
    paths: allowOnly([PLAN_FILE], (rel) => `the implementation-planner writes only docs/plans/*.md, not ${rel}; spec changes go to the spec-creator`),
    bash: [...BASH_DENY, ...noShellWrites('implementation-planner'), ...NO_SCRIPTS],
  },
  implementer: {
    paths: (rel) => {
      for (const [re, reason] of IMPLEMENTER_DENY) if (re.test(rel)) return `${rel}: ${reason}`;
      return null;
    },
    bash: BASH_DENY,
  },
  'test-writer': {
    paths: allowOnly(TEST_FILE, (rel) => `the test-writer writes only test files, test helpers and e2e flows, not ${rel}; report the needed production change`),
    bash: [...BASH_DENY, ...noShellWrites('test-writer'), ...NO_DEPS_BUILD_OR_DB],
  },
  'architecture-reviewer': {
    paths: readOnly('architecture-reviewer'),
    bash: [...BASH_DENY, ...noShellWrites('architecture-reviewer'), ...NO_SCRIPTS],
  },
  'security-reviewer': {
    paths: readOnly('security-reviewer'),
    bash: [...BASH_DENY, ...noShellWrites('security-reviewer'), ...NO_SCRIPTS],
  },
  'plan-verifier': {
    paths: readOnly('plan-verifier'),
    bash: [...BASH_DENY, ...noShellWrites('plan-verifier'), ...NO_BUILD_OR_DB],
  },
  'doc-writer': {
    paths: (rel) => {
      if (rel.startsWith('docs/decisions/')) {
        return ADR_FILE.test(rel) ? null : `ADRs are docs/decisions/NNNN-<slug>.md (or the folder README), not ${rel}`;
      }
      if (DOC_FILE.some((re) => re.test(rel))) return null;
      for (const [re, reason] of DOC_OWNERS) if (re.test(rel)) return `${rel}: ${reason}`;
      return `the doc-writer writes only docs and READMEs, not ${rel}`;
    },
    bash: [...BASH_DENY, ...noShellWrites('doc-writer'), ...NO_SCRIPTS],
  },
};

// ---- Decision --------------------------------------------------------------

/** Path relative to the repo root, with a `.claude/worktrees/<name>/` prefix removed. */
export function repoRelative(filePath, root) {
  const rel = path.relative(root, path.resolve(root, filePath)).split(path.sep).join('/');
  return rel.replace(/^\.claude\/worktrees\/[^/]+\//, '');
}

function checkPath(rules, filePath, root) {
  if (typeof filePath !== 'string' || filePath === '') return 'no file_path in the tool input';
  const rel = repoRelative(filePath, root);
  if (rel.startsWith('../') || rel === '..' || path.isAbsolute(rel)) return `${filePath} is outside the repository`;
  if (SECRET_FILE.test(rel)) return `${rel} holds real keys`;
  return rules.paths(rel);
}

function checkCommand(rules, command) {
  if (typeof command !== 'string') return 'no command in the tool input';
  for (const [re, reason] of rules.bash) if (re.test(command)) return reason;
  return null;
}

/** `null` to allow, or the reason to deny. */
export function decide(role, input, root) {
  if (!Object.hasOwn(ROLES, role)) return `unknown role "${role}"`;
  const rules = ROLES[role];
  const tool = input?.tool_name;
  const args = input?.tool_input ?? {};
  if (tool === 'Write' || tool === 'Edit' || tool === 'NotebookEdit') {
    return checkPath(rules, args.file_path ?? args.notebook_path, root);
  }
  if (tool === 'Bash') return checkCommand(rules, args.command);
  return null;
}

async function main() {
  const role = process.argv[2];
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let input;
  try {
    input = JSON.parse(raw || '{}');
  } catch {
    input = null;
  }
  const root = process.env.CLAUDE_PROJECT_DIR || input?.cwd || process.cwd();
  const reason = input ? decide(role, input, root) : 'could not parse the hook input';
  if (reason) {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: `${role} guard: ${reason}`,
        },
      }),
    );
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
