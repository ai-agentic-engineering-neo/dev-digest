#!/usr/bin/env node
/**
 * Onion layer check for server/. Runs dependency-cruiser and reports violations in the files
 * you changed (vs HEAD, plus untracked files), so legacy violations elsewhere don't drown the signal.
 *
 * Usage (from anywhere inside the repo or a worktree of it):
 *   node .claude/skills/onion-architecture/scripts/check-layers.mjs          # changed files only
 *   node .claude/skills/onion-architecture/scripts/check-layers.mjs --all    # whole server/src
 *   node .claude/skills/onion-architecture/scripts/check-layers.mjs --base main   # diff against another ref
 *
 * Config: server/.dependency-cruiser.cjs if it exists, else this skill's assets/dependency-cruiser.cjs.
 * Exit 0 = no NEW error-level violation in changed files; 1 = at least one; 2 = could not run.
 * "New" = the file is new, or the offending import appears on an added line of the diff.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const all = args.includes('--all');
const baseIdx = args.indexOf('--base');
const base = baseIdx >= 0 ? args[baseIdx + 1] : 'HEAD';

const sh = (cmd, cmdArgs, opts = {}) =>
  execFileSync(cmd, cmdArgs, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });

let root;
try {
  root = sh('git', ['rev-parse', '--show-toplevel']).trim();
} catch {
  console.error('check-layers: not inside a git repository.');
  process.exit(2);
}
const server = join(root, 'server');
const bin = join(server, 'node_modules', '.bin', 'depcruise');
if (!existsSync(bin)) {
  console.error(`check-layers: ${bin} not found. Run \`pnpm install\` in server/ (dependency-cruiser is a server dependency).`);
  process.exit(2);
}
const repoConfig = join(server, '.dependency-cruiser.cjs');
const skillConfig = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'dependency-cruiser.cjs');
const config = existsSync(repoConfig) ? repoConfig : skillConfig;
const known = join(server, '.dependency-cruiser-known-violations.json');

const dcArgs = ['src', '--config', config, '--output-type', 'json'];
if (existsSync(known)) dcArgs.push('--ignore-known', known);

let result;
try {
  result = JSON.parse(sh(bin, dcArgs, { cwd: server }));
} catch (err) {
  // depcruise exits non-zero when errors exist but still prints JSON on stdout.
  const out = err.stdout?.toString();
  if (!out) {
    console.error('check-layers: depcruise failed:\n' + (err.stderr?.toString() || err.message));
    process.exit(2);
  }
  result = JSON.parse(out);
}
const violations = result.summary?.violations ?? [];

// Changed files relative to server/.
const toServerRel = (p) => (p.startsWith('server/') ? p.slice('server/'.length) : null);
const changed = new Map(); // path -> 'new' | 'modified'
if (!all) {
  for (const line of sh('git', ['diff', '--name-status', base, '--', 'server/src'], { cwd: root }).split('\n')) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    const status = parts[0][0];
    const file = toServerRel(parts[parts.length - 1]);
    if (!file || status === 'D') continue;
    changed.set(file, status === 'A' || status === 'R' || status === 'C' ? 'new' : 'modified');
  }
  for (const line of sh('git', ['ls-files', '--others', '--exclude-standard', '--', 'server/src'], { cwd: root }).split('\n')) {
    const file = toServerRel(line.trim());
    if (file) changed.set(file, 'new');
  }
}

const addedLinesCache = new Map();
function addedLines(file) {
  if (!addedLinesCache.has(file)) {
    const diff = sh('git', ['diff', '-U0', base, '--', join('server', file)], { cwd: root });
    addedLinesCache.set(file, diff.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n'));
  }
  return addedLinesCache.get(file);
}
function isNewViolation(v) {
  if (all) return true;
  const kind = changed.get(v.from);
  if (kind === 'new') return true;
  if (kind !== 'modified') return false;
  if (v.rule.name === 'legacy-flat-module-file') return false;
  const nm = v.to.lastIndexOf('node_modules/');
  let stem;
  if (nm >= 0) {
    const pkg = v.to.slice(nm + 'node_modules/'.length).split('/');
    stem = pkg.slice(0, pkg[0].startsWith('@') ? 2 : 1).join('/');
  } else {
    // Match the path tail ("repo-intel/constants"), not just the basename: many files share
    // basenames like constants/helpers/index, which caused false "new" violations.
    const parts = v.to.replace(extname(v.to), '').split('/');
    const tail = parts.slice(-2);
    stem = tail[1] === 'index' ? tail[0] : tail.join('/');
  }
  return addedLines(v.from).includes(stem);
}

const relevant = violations.filter((v) => all || changed.has(v.from));
const fresh = relevant.filter(isNewViolation);
const preexisting = relevant.filter((v) => !isNewViolation(v));
// dependency-cruiser sees imports, not calls: a legacy file that already imports drizzle can gain
// new queries unnoticed. Scan added lines of modified flat module files for DB / Container use.
const LEGACY_FLAT = /^src\/modules\/(?!_shared\/)[^/]+\/(?!index\.ts$)[^/]+\.ts$/;
const NEW_DB_CALL = new RegExp([
  String.raw`\b(?:db|tx)\s*\.\s*(?:select|insert|update|delete|execute|transaction)\s*\(`, // db.select(
  String.raw`\bcontainer\.db\b`,                                                      // container.db (often chained on the next line)
  String.raw`^\s*\.(?:select|insert|update|delete|transaction)\s*\(`,                 // .select( continuation line
  String.raw`\bnew\s+\w+(?:Service|Repository)\s*\(\s*(?:app\.)?container\b`,       // new XService(container)
].join('|'));
// Legacy repository files are persistence code already; only http/service-style flat files are scanned.
const LEGACY_REPOSITORY = /\/repository(?:\.ts|\/)/;
// Passing container members into a module factory is the sanctioned transition wiring:
// `createXModule({ db: container.db })` or a `db: app.container.db,` property line of that call.
const WIRING = /\bcreate\w*Module\s*\(|^\s*\w+\s*:\s*(?:app\.)?container\.\w+\s*,?\s*$/;
for (const [file, kind] of changed) {
  if (kind !== 'modified' || !LEGACY_FLAT.test(file) || LEGACY_REPOSITORY.test(file)) continue;
  for (const line of addedLines(file).split('\n')) {
    const code = line.slice(1);
    if (NEW_DB_CALL.test(code) && !WIRING.test(code)) {
      fresh.push({ from: file, to: `added line: ${line.slice(1).trim().slice(0, 90)}`,
        rule: { name: 'legacy-file-new-db-or-container-call', severity: 'error' } });
    }
  }
}

const pretty = (to) => (to.includes('node_modules/') ? to.slice(to.lastIndexOf('node_modules/')) : to);
const fmt = (v) => `  [${v.rule.severity}] ${v.rule.name}: ${v.from} → ${pretty(v.to)}`;
// One line per legacy file instead of one per import.
const collapse = (list) => {
  const seen = new Set();
  return list.filter((v) => {
    if (v.rule.name !== 'legacy-flat-module-file') return true;
    if (seen.has(v.from)) return false;
    seen.add(v.from);
    return true;
  }).map((v) => (v.rule.name === 'legacy-flat-module-file' ? { ...v, to: '(flat legacy file: move into a ring)' } : v));
};

console.log(`check-layers: config ${config === repoConfig ? 'server/.dependency-cruiser.cjs' : 'skill assets/dependency-cruiser.cjs'}` +
  (all ? ', scope: all of server/src' : `, scope: ${changed.size} changed file(s) vs ${base}`));
if (!all && changed.size === 0) console.log('check-layers: no changed files under server/src.');
if (fresh.length) {
  console.log(`\nViolations introduced by your change (${collapse(fresh).length}):`);
  collapse(fresh).forEach((v) => console.log(fmt(v)));
}
if (preexisting.length) {
  console.log(`\nPre-existing violations in files you touched (${collapse(preexisting).length}) — legacy, do not add more:`);
  collapse(preexisting).forEach((v) => console.log(fmt(v)));
}
const blocking = fresh.filter((v) => v.rule.severity === 'error');
if (!fresh.length && !preexisting.length) console.log('check-layers: OK — no layer violations in scope.');
else if (!blocking.length) console.log('\ncheck-layers: OK — no new error-level violations.');
else console.log(`\ncheck-layers: FAIL — ${blocking.length} new error-level violation(s). Fix them before finishing.`);
process.exit(blocking.length ? 1 : 0);
