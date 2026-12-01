// Deterministic checks of pr-self-review: no model, no tokens. prepare.mjs runs them on the working
// tree; the gate runs them again on what HEAD carries.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { findingKey, matchesAny, run } from './lib.mjs';

/** File access for the working tree. `added(file)` = lines the change adds. */
export function workingTree(root, added) {
  const abs = (p) => join(root, p);
  return {
    added,
    read: (p) => (existsSync(abs(p)) ? readFileSync(abs(p), 'utf8') : null),
    size: (p) => (existsSync(abs(p)) ? statSync(abs(p)).size : 0),
  };
}

/** The same access for the committed content of HEAD. */
export function headTree(root, added) {
  const git = (...a) => run('git', a, { cwd: root });
  return {
    added,
    read: (p) => { const r = git('cat-file', 'blob', `HEAD:${p}`); return r.code === 0 ? r.stdout : null; },
    size: (p) => { const r = git('cat-file', '-s', `HEAD:${p}`); return r.code === 0 ? Number(r.stdout) : 0; },
  };
}

/**
 * Returns { checks: [{ name, status, detail? }], findings }. The layer checker and the client guard
 * test are external tools: they always read the working tree, whatever `tree` is.
 */
export function runChecks({ root, base, files: fileInfo, tree, routing, typecheck = false }) {
  const checks = [];
  const findings = [];
  const add = (f) => findings.push({ source: 'check', confidence: 'high', ...f });
  const live = fileInfo.filter((f) => f.status !== 'D');
  const lineOf = (path, text) => Math.max((tree.read(path) ?? '').split('\n').indexOf(text) + 1, 1);

  // 1. Secrets: committed .env files and well-known key formats on added lines.
  {
    const envFiles = live.filter((f) => /(^|\/)\.env(\.[^/]+)?$/.test(f.path) && !/\.(example|sample|template)$/.test(f.path));
    for (const f of envFiles) add({ skill: 'repo-rules', rule: 'no-env-files', severity: 'critical', file: f.path, line: 1,
      title: '.env file in the change', evidence: f.path, why: '.env files hold secrets (CLAUDE.md: Do not touch).', fix: 'Remove it from the commit; keep values in .env.example as placeholders.' });
    const SECRET = /(-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----|sk-ant-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{40,}|ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,}|AKIA[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10,})/;
    let hits = 0;
    for (const f of live) {
      if (matchesAny(f.path, routing.exclude)) continue;
      const text = tree.added(f);
      if (!SECRET.test(text) || tree.size(f.path) > 1_000_000) continue;
      for (const l of text.split('\n')) {
        const m = l.match(SECRET);
        if (!m) continue;
        hits++;
        add({ skill: 'repo-rules', rule: 'no-secrets', severity: 'critical', file: f.path, line: lineOf(f.path, l),
          title: 'Credential-like string added', evidence: `${m[0].slice(0, 12)}…`, why: 'A committed secret is leaked for good once pushed.', fix: 'Remove it, rotate the key, load it from env (.env.example documents the name).' });
      }
    }
    checks.push({ name: 'secrets', status: envFiles.length || hits ? 'fail' : 'pass' });
  }

  // 2. Already-applied migrations are immutable (CLAUDE.md: add a new one instead).
  {
    const MIG = /^server\/src\/db\/migrations\/[^/]+\.sql$/;
    const bad = fileInfo.filter((f) => (MIG.test(f.path) && ['M', 'D'].includes(f.status)) || (f.status === 'R' && MIG.test(f.oldPath ?? '')));
    for (const f of bad) add({ skill: 'repo-rules', rule: 'immutable-migrations', severity: 'critical', file: f.oldPath ?? f.path, line: 1,
      title: `Applied migration ${f.status === 'D' ? 'deleted' : f.status === 'R' ? 'renamed' : 'modified'}`, evidence: f.oldPath ?? f.path,
      why: 'Databases that already ran it will never run the edit; schemas drift silently.', fix: 'Revert it and add a new migration (pnpm db:generate in server/).' });
    checks.push({ name: 'immutable-migrations', status: bad.length ? 'fail' : 'pass' });
  }

  // 3. @devdigest/shared exists twice; a contract change must land in both copies.
  {
    const S = 'server/src/vendor/shared/', C = 'client/src/vendor/shared/';
    const changedSet = new Set(fileInfo.map((f) => f.path));
    let n = 0;
    for (const f of fileInfo) {
      const [mine, other] = f.path.startsWith(S) ? [S, C] : f.path.startsWith(C) ? [C, S] : [];
      if (!mine) continue;
      const twin = other + f.path.slice(mine.length);
      if (changedSet.has(twin)) continue;
      const b = tree.read(twin);
      const a = tree.read(f.path);
      if (b === null || (a !== null && a === b)) continue; // no twin, or the edit re-synced the copies
      n++;
      add({ skill: 'repo-rules', rule: 'shared-contract-both-copies', severity: 'critical', file: f.path, line: 1,
        title: 'Shared contract changed in one copy only', evidence: `${f.path} changed, ${twin} not`,
        why: 'server and client then disagree on the API shape (CLAUDE.md: apply a contract change to both copies).', fix: `Apply the same change to ${twin}.` });
    }
    checks.push({ name: 'shared-contract-both-copies', status: n ? 'fail' : 'pass' });
  }

  // 4. Onion layers (server/): dependency-cruiser via the onion-architecture skill's checker.
  if (live.some((f) => /^server\/src\/.*\.ts$/.test(f.path))) {
    const checker = join(root, '.claude/skills/onion-architecture/scripts/check-layers.mjs');
    const r = existsSync(checker) ? run('node', [checker, '--base', base], { cwd: root }) : { code: 2, stdout: '', stderr: `${checker} not found` };
    // Exit 1 means "violations" only if the checker actually reported; a crash also exits 1.
    if (r.code === 2 || (r.code !== 0 && r.code !== 1) || !r.stdout.includes('check-layers:')) checks.push({ name: 'onion-layers', status: 'error', detail: tail(r.stderr || r.stdout) });
    else {
      let section = false, n = 0;
      for (const l of r.stdout.split('\n')) {
        if (l.startsWith('Violations introduced')) { section = true; continue; }
        if (l.startsWith('Pre-existing') || l.startsWith('check-layers:')) section = false;
        const m = section && l.match(/^\s*\[(error|warn)\] ([\w-]+): (\S+) → (.+)$/);
        if (!m || m[1] !== 'error') continue;
        n++;
        add({ skill: 'onion-architecture', rule: m[2], severity: 'critical', file: `server/${m[3]}`, line: importLine(`server/${m[3]}`, m[4]),
          title: `Layer violation: ${m[2]}`, evidence: `${m[3]} → ${m[4]}`, why: 'New import breaks the onion dependency rule (ADR 0001).', fix: 'Move the code to the ring that may import it; see onion-architecture SKILL.md "Which ring?".' });
      }
      checks.push({ name: 'onion-layers', status: r.code === 1 ? 'fail' : 'pass', detail: n ? `${n} new error-level violation(s)` : undefined });
    }
  } else checks.push({ name: 'onion-layers', status: 'skipped' });

  // 5. Client import boundaries (frontend-architecture's guard test).
  if (live.some((f) => /^client\/src\/.*\.tsx?$/.test(f.path))) {
    const client = join(root, 'client');
    if (!existsSync(join(client, 'node_modules', '.bin', 'vitest'))) checks.push({ name: 'client-architecture', status: 'error', detail: 'client/node_modules missing: run `pnpm install` in client/' });
    else {
      const r = run('pnpm', ['exec', 'vitest', 'run', 'src/lib/architecture.test.ts'], { cwd: client });
      if (r.code === 0) checks.push({ name: 'client-architecture', status: 'pass' });
      else {
        checks.push({ name: 'client-architecture', status: 'fail' });
        const evidence = tail(r.stdout + r.stderr, 25);
        const f = { skill: 'frontend-architecture', rule: 'architecture-test', severity: 'critical', file: 'client/src/lib/architecture.test.ts', line: 1,
          title: 'Client import-boundary test fails', evidence,
          why: 'Import direction / barrel / default-export rules of ADR 0002 are broken; CI `client` will fail too.', fix: 'Read the failing assertion above and move or re-import the file as frontend-architecture says.' };
        // Test output carries timings; key the finding on the files it names so a waiver stays valid.
        const named = [...new Set((r.stdout + r.stderr).match(/[\w./[\]()-]+\.tsx?\b/g) ?? [])].sort().join(' ');
        add({ ...f, key: findingKey({ ...f, evidence: named }) });
      }
    }
  } else checks.push({ name: 'client-architecture', status: 'skipped' });

  // 6. Optional typecheck of touched packages.
  if (typecheck) {
    for (const [pkg, cmd] of [['server', ['pnpm', 'typecheck']], ['client', ['pnpm', 'typecheck']], ['reviewer-core', ['npm', 'run', 'typecheck']]]) {
      if (!live.some((f) => f.path.startsWith(`${pkg}/`))) continue;
      const r = run(cmd[0], cmd.slice(1), { cwd: join(root, pkg) });
      const name = `typecheck:${pkg}`;
      if (r.code === 0) { checks.push({ name, status: 'pass' }); continue; }
      if (/Missing script|ERR_PNPM_NO_SCRIPT|command not found/.test(r.stderr + r.stdout)) { checks.push({ name, status: 'skipped', detail: 'no typecheck script' }); continue; }
      checks.push({ name, status: 'fail' });
      add({ skill: 'typescript-expert', rule: 'typecheck', severity: 'critical', file: `${pkg}/`, line: 1, title: `${pkg} does not typecheck`,
        evidence: tail(r.stdout + r.stderr, 20), why: 'CI fails on it.', fix: 'Fix the reported type errors.' });
    }
  }

  // 7. CLAUDE.md files stay under 100 lines (root CLAUDE.md rule).
  for (const f of live.filter((x) => /(^|\/)CLAUDE\.md$/.test(x.path))) {
    const n = (tree.read(f.path) ?? '').split('\n').length;
    if (n > 100) add({ skill: 'repo-rules', rule: 'claude-md-length', severity: 'medium', file: f.path, line: 100,
      title: `${f.path} has ${n} lines (limit 100)`, evidence: `${n} lines`, why: 'Long CLAUDE.md files get skimmed; rules stop being followed.', fix: 'Move detail into the package docs/ or insights.md.' });
  }

  return { checks, findings };

  function importLine(path, to) {
    const stem = to.replace(/\.(ts|js|mjs|cjs)$/, '').split('/').slice(-2).join('/').replace(/\/index$/, '');
    const lines = (tree.read(path) ?? '').split('\n');
    const i = lines.findIndex((l) => /\bfrom\b|import\(|require\(/.test(l) && l.includes(stem.split('/').pop()));
    return i >= 0 ? i + 1 : 1;
  }
}

function tail(s, n = 15) { return s.trim().split('\n').slice(-n).join('\n'); }
