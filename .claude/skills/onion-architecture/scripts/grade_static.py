#!/usr/bin/env python3
"""Static facts for grading one eval run of this skill. Prints a summary; writes JSON a grader agent uses as evidence.

usage: python3 grade_static.py <worktree-of-the-run> <out.json>
Facts: changed files, drizzle/db imports outside infrastructure/, Container in application/domain,
@devdigest/shared or zod in domain/, response schema added, check-layers.mjs result, pnpm typecheck,
and the run's new unit tests. Note: a module index.ts may import drizzle/db (composition root), so
treat that entry of `drizzle_or_db_import_outside_infrastructure` as allowed when grading.
"""
import json, os, re, subprocess, sys

wt, out = sys.argv[1], sys.argv[2]
import glob, shutil
env = dict(os.environ)
if not shutil.which('pnpm', path=env.get('PATH')):
    # Non-interactive shells don't load nvm; pick the newest installed Node.
    nvm = sorted(glob.glob(os.path.expanduser('~/.nvm/versions/node/*/bin')))
    if nvm:
        env['PATH'] = nvm[-1] + ':' + env['PATH']
SKILL = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'check-layers.mjs')

def run(cmd, cwd):
    p = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, text=True, timeout=900)
    return p.returncode, (p.stdout + p.stderr)[-4000:]

subprocess.run(['git', 'add', '-N', '.'], cwd=wt, capture_output=True)
names = subprocess.run(['git', 'diff', '--name-status', 'HEAD', '--', 'server/src', 'server/test'],
                       cwd=wt, capture_output=True, text=True).stdout.split('\n')
changed = []
for line in names:
    if not line.strip():
        continue
    parts = line.split('\t')
    changed.append({'status': parts[0], 'path': parts[-1]})

def added(path):
    d = subprocess.run(['git', 'diff', '-U0', 'HEAD', '--', path], cwd=wt, capture_output=True, text=True).stdout
    return [l[1:] for l in d.split('\n') if l.startswith('+') and not l.startswith('+++')]

imports = {}
for c in changed:
    if c['status'].startswith('D') or not c['path'].startswith('server/src'):
        continue
    imports[c['path']] = [l.strip() for l in added(c['path']) if re.search(r"\bfrom\s+['\"]|^\s*import\s", l)]

def flag(pred):
    return sorted({p for p, ls in imports.items() for l in ls if pred(p, l)})

facts = {
    'changed_files': changed,
    'drizzle_or_db_import_outside_infrastructure': flag(lambda p, l: ('drizzle-orm' in l or re.search(r"db/(schema|rows|client)", l))
                                                     and '/infrastructure/' not in p and not p.startswith('server/src/db/')),
    'container_import_in_application_or_domain': flag(lambda p, l: 'platform/container' in l and re.search(r"/(application|domain)/", p)),
    'shared_or_zod_in_domain': flag(lambda p, l: ('@devdigest/shared' in l or re.search(r"['\"]zod['\"]", l)) and '/domain/' in p),
    'response_schema_added': any('response' in l for c in changed for l in added(c['path']) if c['path'].endswith('.ts')),
}
rc, log = run(['node', SKILL], wt)
facts['check_layers'] = {'exit': rc, 'output': log}
rc, log = run(['pnpm', 'typecheck'], os.path.join(wt, 'server'))
facts['typecheck'] = {'exit': rc, 'tail': log[-1500:]}
tests = [c['path'] for c in changed if c['path'].startswith('server/test') or '.test.' in c['path']]
facts['tests_changed'] = tests
if tests:
    rel = [t.replace('server/', '', 1) for t in tests if not t.endswith('.it.test.ts')]
    if rel:
        rc, log = run(['pnpm', 'exec', 'vitest', 'run', *rel], os.path.join(wt, 'server'))
        facts['new_unit_tests'] = {'exit': rc, 'tail': log[-1500:]}
json.dump(facts, open(out, 'w'), indent=2)
print(json.dumps({k: (v if k not in ('changed_files',) else len(v)) for k, v in facts.items() if k not in ('check_layers', 'typecheck', 'new_unit_tests')}, indent=1))
print('check_layers exit', facts['check_layers']['exit'], '| typecheck exit', facts['typecheck']['exit'], '| tests', facts.get('new_unit_tests', {}).get('exit'))
