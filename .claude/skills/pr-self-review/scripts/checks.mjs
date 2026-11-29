#!/usr/bin/env node
// Step 2 of /pr-self-review: deterministic checks, no LLM. Reads run/plan.json, writes run/checks.json.
// Typecheck/test failures set `failFast`, and the skill stops before spending tokens on reviewers.
//
// Usage: node checks.mjs [--no-tests]
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { git, repoRoot, stateDirFor } from './lib/git.mjs';
import { matchAny } from './lib/glob.mjs';
import { takeSnapshot } from './lib/snapshot.mjs';
import { paths, readJson, writeJson, loadRouting, parseArgs } from './lib/state.mjs';

const MINUTE = 60_000;

/** Default command runner. Tests inject their own. */
export function defaultRunner(cmd, args, { cwd, timeout }) {
  const started = Date.now();
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  const output = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  return {
    code: r.status,
    timedOut: r.error?.code === 'ETIMEDOUT' || r.signal === 'SIGTERM',
    spawnError: r.error && r.error.code !== 'ETIMEDOUT' ? r.error.message : null,
    output,
    durationMs: Date.now() - started,
  };
}

function tail(text, n = 40) {
  const lines = (text ?? '').trimEnd().split('\n');
  return lines.slice(-n).join('\n');
}

function finding(f) {
  return { source: 'deterministic', skill: 'deterministic', line: null, confidence: 'high', ...f };
}

// --- package scripts ------------------------------------------------------------------------------

function packageInfo(root, mod) {
  const dir = join(root, mod);
  const pkgPath = join(dir, 'package.json');
  if (!existsSync(pkgPath)) return null;
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const pm = existsSync(join(dir, 'pnpm-lock.yaml')) ? 'pnpm' : 'npm';
  return { dir, pm, scripts: pkg.scripts ?? {}, hasDeps: existsSync(join(dir, 'node_modules')) };
}

function scriptCheck({ root, mod, script, kind, runner, timeout, waivable, findings, checks }) {
  const info = packageInfo(root, mod);
  const id = `${mod}:${script}`;
  if (!info || !info.scripts[script]) {
    checks.push({ id, package: mod, kind, status: 'skipped', reason: `no "${script}" script` });
    return;
  }
  const command = info.pm === 'pnpm' ? ['pnpm', [script]] : ['npm', ['run', '--silent', script]];
  const display = `${command[0]} ${command[1].join(' ')}`;
  if (!info.hasDeps) {
    const reason = `dependencies not installed: run \`${info.pm === 'pnpm' ? 'pnpm install' : 'npm ci'}\` in ${mod}/`;
    checks.push({ id, package: mod, kind, command: display, status: 'error', reason });
    findings.push(
      finding({ check: id, severity: 'CRITICAL', waivable: false, rule: 'check could not run', file: `${mod}/package.json`, title: `${display} could not run in ${mod}/`, evidence: reason, why: 'The change was not type-checked or tested.', fix: reason }),
    );
    return;
  }
  const r = runner(command[0], command[1], { cwd: info.dir, timeout });
  const status = r.code === 0 ? 'pass' : r.timedOut || r.spawnError ? 'error' : 'fail';
  checks.push({ id, package: mod, kind, command: display, status, durationMs: r.durationMs, outputTail: status === 'pass' ? undefined : tail(r.output) });
  if (status !== 'pass') {
    findings.push(
      finding({
        check: id,
        severity: 'CRITICAL',
        waivable,
        rule: kind === 'lint:arch' ? 'lint:arch (dependency-cruiser) must pass' : `${kind} must pass`,
        file: `${mod}/`,
        title: r.timedOut ? `${display} timed out in ${mod}/` : `${display} failed in ${mod}/`,
        evidence: tail(r.output, 15),
        why: kind === 'lint:arch' ? 'A new import breaks the onion-architecture layer rules.' : 'The branch does not build or its tests fail.',
        fix: `Run \`${display}\` in ${mod}/ and fix the reported errors.`,
      }),
    );
  }
}

// --- lint:arch baseline ---------------------------------------------------------------------------

const BASELINE = 'server/.dependency-cruiser-known-violations.json';

export function baselineGrowth(root, mergeBase) {
  const abs = join(root, BASELINE);
  if (!existsSync(abs)) return null;
  const before = git(['show', `${mergeBase}:${BASELINE}`], { cwd: root, allowFail: true });
  if (before === null) return null;
  try {
    const a = JSON.parse(before).length;
    const b = JSON.parse(readFileSync(abs, 'utf8')).length;
    return { before: a, after: b, grew: b > a };
  } catch {
    return null;
  }
}

// --- contract drift -------------------------------------------------------------------------------

const SHARED = /^(server|client)\/src\/vendor\/shared\/(.+)$/;

export function contractDrift(root, snapFiles) {
  const byPath = new Map(snapFiles.map((f) => [f.path, f]));
  const out = [];
  const seen = new Set();
  for (const f of snapFiles) {
    const m = f.path.match(SHARED);
    if (!m) continue;
    const otherSide = m[1] === 'server' ? 'client' : 'server';
    const twin = `${otherSide}/src/vendor/shared/${m[2]}`;
    const pairKey = [f.path, twin].sort().join('|');
    if (seen.has(pairKey)) continue;
    seen.add(pairKey);

    const a = join(root, f.path);
    const b = join(root, twin);
    if (existsSync(a) && existsSync(b) && readFileSync(a, 'utf8') === readFileSync(b, 'utf8')) continue;

    const g = byPath.get(twin);
    const changeOf = (x) => JSON.stringify([x?.diff.added.map((l) => l.content) ?? [], x?.diff.removedLines ?? []]);
    if (g && changeOf(f) === changeOf(g)) continue;

    const reason = !existsSync(b) && existsSync(a)
      ? `${twin} does not exist`
      : g
        ? `${f.path} and ${twin} changed differently`
        : `${twin} was not changed`;
    out.push(
      finding({
        check: 'contract-drift',
        severity: 'CRITICAL',
        waivable: true,
        rule: 'Zod contracts exist twice; change both copies (CLAUDE.md Gotchas)',
        file: f.path,
        title: `Contract drift: ${reason}`,
        evidence: `${f.path} changed; ${reason}`,
        why: 'Server and client validate against different contracts; the copies already drifted once (root INSIGHTS).',
        fix: `Apply the same change to ${twin}.`,
      }),
    );
  }
  return out;
}

// --- secrets --------------------------------------------------------------------------------------

const SECRET_PATTERNS = [
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['GitHub token', /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b/],
  ['GitHub fine-grained token', /\bgithub_pat_[A-Za-z0-9_]{22,}\b/],
  ['Anthropic API key', /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ['OpenRouter API key', /\bsk-or-v1-[A-Za-z0-9]{20,}/],
  ['OpenAI API key', /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}/],
  ['npm token', /\bnpm_[A-Za-z0-9]{36}\b/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Private key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
];
// postgres://user:password@host — CRITICAL unless the host is local or the password is a placeholder.
const DB_URI = /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|amqps?):\/\/[^:\s/@]+:([^@\s]+)@([^/:\s?]+)/i;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|db|postgres|host\.docker\.internal|host|hostname|example\.(com|org|net))$/i;
// Words people put in docs and comments instead of a real credential.
const PLACEHOLDER_WORD = /^(pass(word)?|passwd|pwd|secret|user|token|key)$/i;
// Regex/code-looking values (pattern definitions, template expressions) are not credentials.
const CODE_LIKE = /[()[\]|*{}]/;
// Keyword may be part of a longer name (JWT_SECRET, dbPassword, OPENAI_API_KEY); quoted value anywhere,
// unquoted value only in env-style lines (KEY=value).
const SECRET_NAME = '[A-Za-z0-9_]*(?:password|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|private[_-]?key)[A-Za-z0-9_]*';
const GENERIC_SECRET_QUOTED = new RegExp(`(${SECRET_NAME})["'\`]?\\s*[:=]\\s*["'\`]([^"'\`\\s]{12,})["'\`]`, 'i');
const GENERIC_SECRET_ENV = new RegExp(`^\\s*(?:export\\s+)?(${SECRET_NAME})=([^\\s"'\`#]{12,})\\s*$`, 'i');
// Anchored: a real password that merely contains "test" or "$" must still be reported.
const PLACEHOLDER =
  /^\$\{?[A-Za-z_][A-Za-z0-9_]*\}?$|^<[^>]*>$|^process\.env\.|^(secret|config|env|settings)\.|example|changeme|change-me|^your[-_]|placeholder|redacted|^x{4,}$|^\*+$|^(dummy|fake|test|mock|sample|devdigest)[\w-]*$/i;
const ENV_FILE = /(^|\/)\.env(\.[\w-]+)*$/;
const ENV_OK = /\.(example|sample|template|dist)$/;

/** Show only enough of a secret to find it; never repeat it in reports. */
export function mask(s) {
  return s.length <= 8 ? '****' : `${s.slice(0, 4)}…${'*'.repeat(6)}`;
}

export function scanSecrets(snapFiles, skipGlobs = []) {
  const out = [];
  for (const f of snapFiles) {
    if (f.status === 'D' || f.binary) continue;
    if (ENV_FILE.test(f.path) && !ENV_OK.test(f.path)) {
      out.push(
        finding({ check: 'secrets', severity: 'CRITICAL', waivable: true, rule: 'No .env files in the repo', file: f.path, title: `Env file added: ${f.path}`, evidence: f.path, why: '.env files hold real credentials and are gitignored for that reason.', fix: 'Remove it from the change (and rotate anything it contained if it was ever pushed).' }),
      );
      continue;
    }
    // Skipped files (dist/, snapshots, lockfiles) still get the provider-key scan; only the generic one is skipped.
    const skipped = matchAny(f.path, skipGlobs);
    for (const { line, content } of f.diff.added) {
      let hit = false;
      for (const [label, re] of SECRET_PATTERNS) {
        const m = content.match(re);
        if (!m) continue;
        hit = true;
        out.push(
          finding({ check: 'secrets', severity: 'CRITICAL', waivable: true, rule: 'No hardcoded secrets', file: f.path, line, title: `${label} in added code`, evidence: `${label}: ${mask(m[0])}`, why: 'A committed secret is exposed to everyone with repo access and stays in git history.', fix: 'Remove it, load it from env/config, and rotate the key.' }),
        );
        break;
      }
      if (hit || skipped) continue;
      const u = content.match(DB_URI);
      if (u && !LOCAL_HOST.test(u[2]) && !PLACEHOLDER.test(u[1]) && !PLACEHOLDER_WORD.test(u[1])) {
        out.push(
          finding({ check: 'secrets', severity: 'CRITICAL', waivable: true, rule: 'No hardcoded secrets', file: f.path, line, title: 'Database URI with an embedded password', evidence: `password ${mask(u[1])} for host ${u[2]}`, why: 'A committed DB password is exposed to everyone with repo access and stays in git history.', fix: 'Read the URI from env (DATABASE_URL) and rotate the password.' }),
        );
        continue;
      }
      const g = content.match(GENERIC_SECRET_QUOTED) ?? content.match(GENERIC_SECRET_ENV);
      if (g && !PLACEHOLDER.test(g[2]) && !PLACEHOLDER_WORD.test(g[2]) && !CODE_LIKE.test(g[2])) {
        out.push(
          finding({ check: 'secrets', severity: 'WARNING', waivable: true, rule: 'No hardcoded secrets', file: f.path, line, title: `Possible hardcoded ${g[1]}`, evidence: `${g[1]} = ${mask(g[2])}`, why: 'Looks like a credential literal.', fix: 'Load it from env/config if it is real.' }),
        );
      }
    }
  }
  return out;
}

// --- migrations -----------------------------------------------------------------------------------

/** New `text('col', { enum: [...] })` columns (declared on added lines) that no `check(` mentions. */
export function enumsWithoutCheck(fileText, addedLineNumbers) {
  const out = [];
  const re = /(\w+)\s*:\s*text\(\s*['"](\w+)['"]\s*,\s*\{\s*enum\s*:/g;
  const checks = [...fileText.matchAll(/check\(/g)].map((m) => fileText.slice(m.index, m.index + 400));
  let m;
  while ((m = re.exec(fileText))) {
    const line = fileText.slice(0, m.index).split('\n').length;
    const declLines = fileText.slice(m.index, m.index + m[0].length).split('\n').length;
    const touched = Array.from({ length: declLines }, (_, i) => line + i).some((l) => addedLineNumbers.has(l));
    if (!touched) continue;
    const [, prop, col] = m;
    const covered = checks.some((c) => c.includes(prop) || c.includes(col));
    if (!covered) out.push({ prop, col, line });
  }
  return out;
}

export function migrationCheck(root, runner, { timeout = 2 * MINUTE } = {}) {
  const serverDir = join(root, 'server');
  const migrations = join(serverDir, 'src', 'db', 'migrations');
  if (!existsSync(join(serverDir, 'node_modules'))) {
    return { status: 'error', reason: 'server dependencies not installed: run `pnpm install` in server/' };
  }
  if (!existsSync(migrations)) return { status: 'skipped', reason: 'no server/src/db/migrations' };
  const tmp = mkdtempSync(join(tmpdir(), 'pr-self-review-mig-'));
  try {
    const out = join(tmp, 'migrations');
    cpSync(migrations, out, { recursive: true });
    const before = new Set(readdirSync(out).filter((n) => n.endsWith('.sql')));
    const config = join(tmp, 'drizzle.config.json');
    // drizzle-kit prefixes "./" to `out`, so absolute paths break: pass paths relative to server/.
    writeFileSync(config, JSON.stringify({ schema: './src/db/schema.ts', out: relative(serverDir, out), dialect: 'postgresql' }, null, 2));
    const r = runner('pnpm', ['exec', 'drizzle-kit', 'generate', '--config', config], { cwd: serverDir, timeout });
    const created = readdirSync(out).filter((n) => n.endsWith('.sql') && !before.has(n));
    if (created.length) return { status: 'fail', created, outputTail: tail(r.output, 20), durationMs: r.durationMs };
    // drizzle-kit can exit 0 on errors (e.g. ENOENT), so only its explicit "no changes" message counts as a pass.
    if (r.code === 0 && !r.timedOut && /No schema changes/i.test(r.output)) return { status: 'pass', durationMs: r.durationMs };
    return { status: 'inconclusive', outputTail: tail(r.output, 20), durationMs: r.durationMs };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// --- orchestration --------------------------------------------------------------------------------

export function runChecks({ plan, routing, runner = defaultRunner, tests = true }) {
  const root = plan.repoRoot;
  const checks = [];
  const findings = [];
  const warnings = [];

  const snap = takeSnapshot(root, routing, { baseRef: plan.base.mergeBase, fetch: false });
  if (snap.diffHash !== plan.diffHash) warnings.push('files changed since collect.mjs ran; rerun /pr-self-review for an exact result');

  for (const mod of plan.packages) {
    scriptCheck({ root, mod, script: 'typecheck', kind: 'typecheck', runner, timeout: 5 * MINUTE, waivable: false, findings, checks });
    if (tests) scriptCheck({ root, mod, script: 'test', kind: 'test', runner, timeout: 10 * MINUTE, waivable: false, findings, checks });
    if (mod === 'server') scriptCheck({ root, mod, script: 'lint:arch', kind: 'lint:arch', runner, timeout: 3 * MINUTE, waivable: true, findings, checks });
  }

  if (plan.packages.includes('server') || plan.files.some((f) => f.path === BASELINE)) {
    const g = baselineGrowth(root, plan.base.mergeBase);
    if (g) {
      checks.push({ id: 'server:lint-arch-baseline', package: 'server', kind: 'lint:arch', status: g.grew ? 'fail' : 'pass', detail: `${g.before} → ${g.after}` });
      if (g.grew)
        findings.push(
          finding({ check: 'server:lint-arch-baseline', severity: 'CRITICAL', waivable: true, rule: 'The lint:arch baseline must not grow', file: BASELINE, title: `lint:arch baseline grew from ${g.before} to ${g.after} violations`, evidence: `${g.before} → ${g.after} known violations`, why: 'Growing the baseline hides new layer violations instead of fixing them.', fix: 'Fix the new violations and regenerate the baseline without them.' }),
        );
    }
  }

  const drift = contractDrift(root, snap.files);
  checks.push({ id: 'contract-drift', kind: 'contract-drift', status: drift.length ? 'fail' : 'pass' });
  findings.push(...drift);

  const secrets = scanSecrets(snap.files, routing.skip ?? []);
  checks.push({ id: 'secrets', kind: 'secrets', status: secrets.some((s) => s.severity === 'CRITICAL') ? 'fail' : 'pass' });
  findings.push(...secrets);

  if (plan.schemaChanged) {
    const r = migrationCheck(root, runner);
    checks.push({ id: 'server:migration', package: 'server', kind: 'migration', ...r });
    if (r.status === 'fail')
      findings.push(
        finding({ check: 'server:migration', severity: 'CRITICAL', waivable: true, rule: 'Schema change needs a migration', file: 'server/src/db/schema.ts', title: 'Schema changed, migration missing', evidence: `drizzle-kit generate would create: ${r.created.join(', ')}`, why: 'The DB will not match the code; queries on new columns fail at runtime.', fix: 'Run `pnpm db:generate` in server/ and commit the migration.' }),
      );
    else if (r.status === 'inconclusive' || r.status === 'error')
      findings.push(
        finding({ check: 'server:migration', severity: 'WARNING', waivable: true, rule: 'Schema change needs a migration', file: 'server/src/db/schema.ts', title: 'Migration check inconclusive', evidence: r.reason ?? r.outputTail ?? '', why: 'drizzle-kit asked a question, timed out or could not run.', fix: 'Run `pnpm db:generate` in server/ yourself and check the result.' }),
      );

    for (const f of snap.files) {
      if (f.status === 'D' || !matchAny(f.path, routing.schemaFiles ?? [])) continue;
      const abs = join(root, f.path);
      if (!existsSync(abs)) continue;
      const added = new Set(f.diff.added.map((a) => a.line));
      for (const e of enumsWithoutCheck(readFileSync(abs, 'utf8'), added))
        findings.push(
          finding({ check: 'server:enum-check', severity: 'WARNING', waivable: true, rule: 'INSIGHTS: Drizzle text enums have no CHECK constraint', file: f.path, line: e.line, title: `Enum column "${e.col}" has no check()`, evidence: `${e.prop}: text('${e.col}', { enum: … })`, why: 'Drizzle enums only narrow the TS type; the DB accepts any string.', fix: 'Add a check() in the table extras and run `pnpm db:generate`.' }),
        );
    }
  }

  const failFast = checks.some((c) => (c.kind === 'typecheck' || c.kind === 'test') && (c.status === 'fail' || c.status === 'error'));
  return { version: 1, generatedAt: new Date().toISOString(), diffHash: plan.diffHash, checks, findings, failFast, warnings };
}

export function formatChecks(res) {
  const out = ['Deterministic checks:'];
  for (const c of res.checks) {
    const icon = { pass: '✓', fail: '✖', error: '✖', skipped: '–', inconclusive: '?' }[c.status] ?? '•';
    out.push(`  ${icon} ${c.id}${c.command ? ` (${c.command})` : ''}${c.detail ? ` ${c.detail}` : ''}${c.reason ? ` — ${c.reason}` : ''}`);
  }
  for (const w of res.warnings) out.push(`! ${w}`);
  const crit = res.findings.filter((f) => f.severity === 'CRITICAL').length;
  out.push(`${crit} critical, ${res.findings.length - crit} other deterministic finding(s).`);
  if (res.failFast) out.push('FAIL FAST: typecheck or tests fail. Skip the LLM review, run `gate.mjs finalize`, fix first.');
  return out.join('\n');
}

function main() {
  const args = parseArgs(process.argv.slice(2), ['no-tests']);
  try {
    const root = repoRoot();
    const P = paths(stateDirFor(root));
    const plan = readJson(P.plan);
    if (!plan) throw new Error('no run/plan.json: run collect.mjs first');
    const res = runChecks({ plan, routing: loadRouting().config, tests: !args['no-tests'] });
    writeJson(P.checks, res);
    console.log(formatChecks(res));
  } catch (err) {
    console.error(`pr-self-review checks: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
