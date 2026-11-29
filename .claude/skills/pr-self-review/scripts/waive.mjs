#!/usr/bin/env node
// Waive one CRITICAL finding with a reason. Meant for the USER only: the PreToolUse hook refuses this command
// when Claude runs it (terminal or `! node …` in Claude Code still work). That hook is a best-effort guard that
// matches command text; it does not make waivers tamper-proof (see README "Limitations").
//
//   node .claude/skills/pr-self-review/scripts/waive.mjs <finding-id> "<reason>"
//   node .claude/skills/pr-self-review/scripts/waive.mjs --list
//   node .claude/skills/pr-self-review/scripts/waive.mjs --remove <finding-id>
import { pathToFileURL } from 'node:url';
import { git, repoRoot, stateDirFor } from './lib/git.mjs';
import { paths, readJson, writeJson, loadRouting, parseArgs } from './lib/state.mjs';
import { finalize } from './lib/core.mjs';
import { takeSnapshot } from './lib/snapshot.mjs';
import { formatChat } from './lib/render.mjs';
import { publish } from './gate.mjs';

export function addWaiver(P, { id, reason, by, now = new Date() }) {
  const result = readJson(P.result);
  if (!result) throw new Error('no review result: run /pr-self-review first');
  const f = result.findings.find((x) => x.id === id);
  if (!f) throw new Error(`no finding with id ${id} in the last review`);
  if (f.severity !== 'CRITICAL') throw new Error(`${id} is ${f.severity}; only CRITICAL findings block, so there is nothing to waive`);
  if (f.waivable === false) throw new Error(`${id} (${f.title}) cannot be waived: typecheck and test failures must be fixed`);
  if (!reason || reason.trim().length < 10) throw new Error('give a real reason (at least 10 characters)');
  const store = readJson(P.waivers, { waivers: [] });
  store.waivers = (store.waivers ?? []).filter((w) => w.id !== id);
  store.waivers.push({ id, reason: reason.trim(), by, at: now.toISOString(), title: f.title, file: f.file });
  writeJson(P.waivers, store);
  return f;
}

/** Re-apply waivers to the last run without re-reviewing, if nothing changed since. */
function reapply(root, P) {
  const plan = readJson(P.plan);
  const routing = loadRouting();
  const snap = plan && takeSnapshot(root, routing.config, { baseRef: plan.base.mergeBase, fetch: false });
  if (plan && readJson(P.merged) && snap.diffHash === plan.diffHash) {
    const result = finalize(P);
    console.log(formatChat(result, P.report));
    publish(root, P, routing);
  } else {
    console.log('files changed since the last run: rerun /pr-self-review to apply the change.');
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2), ['list']);
  const root = repoRoot();
  const P = paths(stateDirFor(root));
  try {
    if (args.list) {
      const ws = readJson(P.waivers, { waivers: [] }).waivers ?? [];
      if (!ws.length) console.log('no waivers');
      for (const w of ws) console.log(`${w.id}  ${w.by}  ${w.at.slice(0, 10)}  ${w.file}: ${w.title}\n    reason: ${w.reason}`);
      return;
    }
    if (args.remove) {
      const store = readJson(P.waivers, { waivers: [] });
      store.waivers = (store.waivers ?? []).filter((w) => w.id !== args.remove);
      writeJson(P.waivers, store);
      console.log(`removed waiver ${args.remove}`);
      reapply(root, P);
      return;
    }
    const [id, ...rest] = args._;
    if (!id) throw new Error('usage: waive.mjs <finding-id> "<reason>"  |  --list  |  --remove <id>');
    const by = (git(['config', 'user.name'], { cwd: root, allowFail: true }) ?? '').trim() || 'unknown';
    const f = addWaiver(P, { id, reason: rest.join(' '), by });
    console.log(`waived ${id}: ${f.title}`);
    reapply(root, P);
  } catch (err) {
    console.error(`pr-self-review waive: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
