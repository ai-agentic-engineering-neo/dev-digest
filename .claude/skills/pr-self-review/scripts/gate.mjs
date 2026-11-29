#!/usr/bin/env node
// Steps 4–6 of /pr-self-review and the GitHub side.
//
//   node gate.mjs merge [--fail-fast]   collect findings, render verifier prompts (run/merged.json)
//   node gate.mjs finalize [--no-github] verdict → result.json, report.md, pr-summary.md; post status + PR summary
//   node gate.mjs check [--json]        is the last review valid for a PR right now? exit 0 yes, 2 no
//   node gate.mjs post-status           post the commit status for the reviewed HEAD
//   node gate.mjs sync-summary          put pr-summary.md into the open PR's body (marker block)
import { pathToFileURL } from 'node:url';
import { repoRoot, stateDirFor } from './lib/git.mjs';
import { paths, readJson, readText, loadRouting, parseArgs } from './lib/state.mjs';
import { merge, finalize, freshness } from './lib/core.mjs';
import { formatChat } from './lib/render.mjs';
import { postStatus, syncPrSummary, ghAvailable } from './lib/gh.mjs';

/** Post the status and refresh the PR block when the result matches HEAD. Never throws. */
export function publish(root, P, routing, { log = console.log } = {}) {
  const result = readJson(P.result);
  if (!result) return;
  if (!ghAvailable()) {
    log('GitHub: skipped (gh CLI not installed); the required status will stay pending until gh is set up.');
    return;
  }
  const f = freshness(root, routing, { result, requireFull: true, requirePass: false });
  if (!f.ok) {
    log(`GitHub: status not posted (${f.reasons.join('; ')}).`);
    const s = syncPrSummary(root, { summary: '', fresh: false, headSha: result.headSha });
    if (s.ok && s.changed) log('GitHub: marked the PR summary as stale.');
    return;
  }
  const st = postStatus(root, result);
  log(st.ok ? `GitHub: status pr-self-review=${st.state} on ${result.headSha.slice(0, 7)}.` : `GitHub: status not posted (${st.reason}).`);
  const s = syncPrSummary(root, { summary: readText(P.summary), fresh: true, headSha: result.headSha });
  if (s.ok && s.changed) log(`GitHub: PR summary updated (${s.url}).`);
  else if (!s.ok && !/no pull requests found/i.test(s.reason ?? '')) log(`GitHub: PR summary not updated (${s.reason}).`);
}

function main() {
  const args = parseArgs(process.argv.slice(2), ['fail-fast', 'no-github', 'json']);
  const cmd = args._[0];
  const root = repoRoot();
  const P = paths(stateDirFor(root));
  const routing = loadRouting();
  try {
    if (cmd === 'merge') {
      const m = merge(P, { failFast: Boolean(args['fail-fast']) });
      const todo = m.toVerify.filter((v) => !v.cached);
      console.log(`merged ${m.findings.length} finding(s); ${m.incomplete.length} incomplete bucket(s).`);
      for (const i of m.incomplete) console.log(`  incomplete: ${i.id}: ${i.error}`);
      console.log(`criticals to verify: ${todo.length} (${m.toVerify.length - todo.length} cached)`);
      for (const v of todo) console.log(`  • ${v.id}\n      prompt: ${v.promptPath}\n      output: ${v.outputPath}`);
    } else if (cmd === 'finalize') {
      if (args['fail-fast'] || !readJson(P.merged)) merge(P, { failFast: Boolean(args['fail-fast']) });
      const result = finalize(P);
      console.log(formatChat(result, P.report));
      console.log(`PR summary block: ${P.summary}`);
      if (!args['no-github']) publish(root, P, routing);
    } else if (cmd === 'check') {
      const result = readJson(P.result);
      const f = freshness(root, routing, { result });
      if (args.json) console.log(JSON.stringify(f));
      else console.log(f.ok ? `OK: ${result.verdict} review of ${result.headSha.slice(0, 7)} is current.` : `NOT OK:\n  - ${f.reasons.join('\n  - ')}`);
      process.exit(f.ok ? 0 : 2);
    } else if (cmd === 'post-status') {
      const result = readJson(P.result);
      const f = freshness(root, routing, { result, requirePass: false });
      if (!f.ok) {
        console.log(`not posted: ${f.reasons.join('; ')}`);
        process.exit(2);
      }
      const st = postStatus(root, result);
      console.log(st.ok ? `posted ${st.state}` : `not posted: ${st.reason}`);
      process.exit(st.ok ? 0 : 1);
    } else if (cmd === 'sync-summary') {
      publish(root, P, routing);
    } else {
      console.error('usage: gate.mjs merge|finalize|check|post-status|sync-summary');
      process.exit(64);
    }
  } catch (err) {
    console.error(`pr-self-review gate: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
