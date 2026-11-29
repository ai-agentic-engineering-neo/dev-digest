// Markdown for report.md, the PR-body summary block, the chat summary and the GitHub status description.

export const START = '<!-- pr-self-review:start -->';
export const END = '<!-- pr-self-review:end -->';

const ICON = { PASS: '✅', BLOCK: '⛔', INCOMPLETE: '⚠️' };

/** A repo path for markdown inside backticks: escaped like any untrusted text, backticks replaced. */
function pathText(p) {
  return oneLine(p, 200).replace(/`/g, "'");
}

function loc(f) {
  const file = pathText(f.file);
  return f.line ? `${file}:${f.line}` : file;
}

/**
 * One line of untrusted (LLM or code) text. `<` and `>` become entities, so no input can rebuild an HTML comment
 * or our start/end markers (single-pass replacements of "<!--" can be undone by inputs like "<!---").
 */
export function oneLine(s, n = 160) {
  const t = String(s ?? '').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

export function statusDescription(result) {
  const c = result.counts;
  return oneLine(`${result.verdict} · ${c.critical} critical · ${c.warning} warning · ${c.waived} waived (${result.mode})`, 140);
}

function bySkill(findings) {
  const m = new Map();
  for (const f of findings) {
    for (const s of f.skills ?? [f.skill]) m.set(s, (m.get(s) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

function checksLine(checks = []) {
  return checks
    .filter((c) => c.status !== 'skipped')
    .map((c) => `${c.status === 'pass' ? '✓' : c.status === 'inconclusive' ? '?' : '✖'} ${c.id}`)
    .join(' · ');
}

function specSection(specResults = [], lines) {
  for (const s of specResults) {
    const crit = s.criteria ?? [];
    const n = (st) => crit.filter((c) => c.status === st).length;
    lines.push(`- \`${pathText(s.spec)}\`: ${n('met')} met, ${n('partial')} partial, ${n('missing')} missing, ${n('not-verifiable')} not verifiable`);
    for (const c of crit.filter((x) => x.contradicts)) lines.push(`  - **contradicts spec:** ${oneLine(c.criterion, 1000)} (${oneLine(c.evidence, 1000)})`);
    for (const c of crit.filter((x) => !x.contradicts && (x.status === 'missing' || x.status === 'partial')))
      lines.push(`  - ${c.status}: ${oneLine(c.criterion)}`);
  }
}

export function renderReport(result) {
  const L = [];
  const c = result.counts;
  L.push(`# PR self review: ${ICON[result.verdict]} ${result.verdict}`, '');
  L.push(`- Mode: ${result.mode} · base \`${result.base.ref}\` @ \`${result.base.mergeBase.slice(0, 7)}\` · HEAD \`${result.headSha.slice(0, 7)}\` · branch \`${result.branch}\``);
  L.push(`- Reviewed: ${result.reviewedAt}`);
  L.push(`- Findings: ${c.critical} critical, ${c.warning} warning, ${c.suggestion} suggestion, ${c.waived} waived critical`);
  if (result.dirtyAtReview?.length) L.push(`- Uncommitted tracked files at review time: ${result.dirtyAtReview.join(', ')}`);
  if (result.incomplete?.length) {
    L.push('', '## Incomplete', '');
    for (const i of result.incomplete) L.push(`- ${i.id}: ${i.error}`);
  }
  L.push('', '## Deterministic checks', '', checksLine(result.checks) || '(none)');

  const sections = [
    ['Critical', (f) => f.severity === 'CRITICAL' && !f.waived],
    ['Waived critical', (f) => f.severity === 'CRITICAL' && f.waived],
    ['Warnings', (f) => f.severity === 'WARNING'],
    ['Suggestions', (f) => f.severity === 'SUGGESTION'],
  ];
  for (const [title, pred] of sections) {
    const items = result.findings.filter(pred);
    if (!items.length) continue;
    L.push('', `## ${title} (${items.length})`, '');
    for (const f of items) {
      L.push(`### \`${f.id}\` ${oneLine(f.title, 200)}`);
      L.push(`- Where: \`${loc(f)}\` · skill: ${(f.skills ?? [f.skill]).join(', ')} · rule: ${oneLine(f.rule, 200)}`);
      if (f.evidence) L.push('', '```', String(f.evidence).trimEnd().split('\n').slice(0, 15).join('\n'), '```');
      if (f.why) L.push(`- Why: ${oneLine(f.why, 400)}`);
      if (f.fix) L.push(`- Fix: ${oneLine(f.fix, 400)}`);
      if (f.verification) L.push(`- Verifier: ${f.verification.verdict} (${oneLine(f.verification.reason, 200)})`);
      if (f.note) L.push(`- Note: ${f.note}`);
      if (f.waived) L.push(`- Waived by ${f.waived.by} at ${f.waived.at}: ${oneLine(f.waived.reason, 300)}`);
      if (f.severity === 'CRITICAL' && !f.waived && f.waivable !== false)
        L.push(`- To waive (user only): \`node .claude/skills/pr-self-review/scripts/waive.mjs ${f.id} "<reason>"\``);
      L.push('');
    }
  }
  if (result.specResults?.length) {
    L.push('', '## Spec coverage', '');
    specSection(result.specResults, L);
  } else if (result.mode === 'full') L.push('', '## Spec coverage', '', 'No spec found for this change.');
  if (result.notReviewed?.length) L.push('', '## Not reviewed by any skill', '', ...result.notReviewed.map((p) => `- ${p}`));
  return `${L.join('\n')}\n`;
}

export function renderSummary(result) {
  const c = result.counts;
  const L = [START, '## PR self review', ''];
  L.push(`**${ICON[result.verdict]} ${result.verdict}** · mode \`${result.mode}\` · reviewed \`${result.headSha.slice(0, 7)}\` · ${result.reviewedAt.slice(0, 10)}`);
  L.push('');
  L.push(`| Critical | Warning | Suggestion | Waived |`, `|---|---|---|---|`, `| ${c.critical} | ${c.warning} | ${c.suggestion} | ${c.waived} |`);
  const skills = bySkill(result.findings);
  if (skills.length) L.push('', `By skill: ${skills.map(([s, n]) => `${s} ${n}`).join(' · ')}`);
  L.push('', `Checks: ${checksLine(result.checks) || '(none)'}`);
  const waived = result.findings.filter((f) => f.waived);
  if (waived.length) {
    L.push('', '**Waived critical findings**', '');
    for (const f of waived) L.push(`- \`${f.id}\` ${oneLine(f.title)} (\`${loc(f)}\`): ${oneLine(f.waived.reason, 300)} (${f.waived.by}, ${f.waived.at.slice(0, 10)})`);
  }
  const open = result.findings.filter((f) => f.severity === 'CRITICAL' && !f.waived);
  if (open.length) {
    L.push('', '**Open critical findings**', '');
    for (const f of open) L.push(`- \`${f.id}\` ${oneLine(f.title)} (\`${loc(f)}\`)`);
  }
  if (result.specResults?.length) {
    L.push('', '**Spec coverage**', '');
    specSection(result.specResults, L);
  }
  if (result.notReviewed?.length) L.push('', `Not reviewed by any skill: ${result.notReviewed.map((p) => `\`${pathText(p)}\``).join(', ')}`);
  L.push(END);
  return `${L.join('\n')}\n`;
}

/** Replace the marker block in a PR body, or append it. Text outside the markers is never touched. */
export function replaceSummaryBlock(body, block) {
  const text = body ?? '';
  const s = text.indexOf(START);
  const e = s === -1 ? -1 : text.indexOf(END, s + START.length);
  const clean = block.trimEnd();
  if (s !== -1 && e > s) return `${text.slice(0, s)}${clean}${text.slice(e + END.length)}`;
  return `${text.trimEnd()}${text.trim() ? '\n\n' : ''}${clean}\n`;
}

/** Mark an existing block stale (the branch moved past the reviewed commit). No block → body unchanged. */
export function markSummaryStale(body, reviewedSha) {
  const text = body ?? '';
  const s = text.indexOf(START);
  const e = s === -1 ? -1 : text.indexOf(END, s + START.length);
  if (s === -1 || e === -1) return text;
  const note = `> ⚠️ Stale: this review covers \`${reviewedSha.slice(0, 7)}\`; the branch has changed since. Rerun /pr-self-review.`;
  const inner = text.slice(s + START.length, e).replace(/^\n> ⚠️ Stale:.*\n/, '\n');
  return `${text.slice(0, s)}${START}\n${note}${inner}${text.slice(e)}`;
}

export function formatChat(result, reportPath) {
  const c = result.counts;
  const L = [`${ICON[result.verdict]} ${result.verdict} · ${c.critical} critical · ${c.warning} warning · ${c.suggestion} suggestion · ${c.waived} waived (${result.mode})`];
  for (const f of result.findings.filter((x) => x.severity === 'CRITICAL'))
    L.push(`  ${f.waived ? '(waived) ' : ''}${f.id} ${oneLine(f.title, 120)} — ${loc(f)} [${(f.skills ?? [f.skill]).join(', ')}]`);
  for (const i of result.incomplete ?? []) L.push(`  incomplete: ${i.id}: ${i.error}`);
  L.push(`report: ${reportPath}`);
  return L.join('\n');
}
