import type { BlastCallerHop, BlastDegradedReason, BlastRadiusResponse } from '@devdigest/shared';
import { wrapData } from './format.js';

/** Plain-language reason of a degraded blast radius (same wording as the UI). */
export const BLAST_REASON_TEXT: Record<BlastDegradedReason, string> = {
  flag_off: 'repo-intel is turned off (REPO_INTEL_ENABLED=false)',
  index_failed: 'indexing failed',
  index_partial: 'the index is partial, some callers may be missing',
  repo_too_large: 'the repository is too large to index fully',
  no_data: 'the repository has not been indexed yet',
};

interface CallerNode {
  caller: BlastCallerHop;
  children: BlastCallerHop[];
}

/** Direct callers in server order, each followed by the callers that go through it; orphans last. */
function nestCallers(callers: BlastCallerHop[]): CallerNode[] {
  const direct: CallerNode[] = callers.filter((c) => c.depth === 1).map((caller) => ({ caller, children: [] }));
  const orphans: CallerNode[] = [];
  for (const c of callers.filter((x) => x.depth > 1)) {
    const parent = direct.find((n) => n.caller.name === c.via);
    if (parent) parent.children.push(c);
    else orphans.push({ caller: c, children: [] });
  }
  return [...direct, ...orphans];
}

function callerLine(c: BlastCallerHop, indent: string, withVia: boolean): string {
  return `${indent}↳ ${c.file}:${c.line} (${c.name})${withVia ? ` via ${c.via}` : ''}`;
}

/** Compact text of a blast radius: the same numbers, symbols, callers, endpoints and crons as the UI. */
export function blastText(slug: string, pr: number, b: BlastRadiusResponse, symbolsMax: number): string {
  const s = b.stats;
  const lines = [
    `Blast radius of ${slug}#${pr}: ${s.symbols} symbols · ${s.callers} callers (${s.indirect_callers} indirect) · ${s.endpoints} endpoints · ${s.crons} crons · depth ${b.max_depth}`,
  ];
  if (b.degraded) {
    const reason = b.reason ?? 'no_data';
    lines.push(
      `Index incomplete: ${BLAST_REASON_TEXT[reason]}.` +
        (reason === 'flag_off'
          ? ' Enable repo-intel on the API (REPO_INTEL_ENABLED).'
          : ' Resync the repo in DevDigest (PR Overview → Blast radius → Resync).'),
    );
  }
  if (b.downstream.length === 0) {
    lines.push(`${b.changed_symbols.length} changed symbol(s), no downstream callers found.`);
    return lines.join('\n');
  }

  const shown = b.downstream.slice(0, symbolsMax);
  const body: string[] = [];
  for (const d of shown) {
    const indirect = d.callers.filter((c) => c.depth > 1).length;
    const capped = d.callers.length >= b.max_callers_per_symbol ? ` [capped at ${b.max_callers_per_symbol}]` : '';
    body.push(
      `${d.symbol}() — ${d.callers.length} callers${indirect > 0 ? ` (${indirect} indirect)` : ''}${capped}`,
    );
    for (const n of nestCallers(d.callers)) {
      body.push(callerLine(n.caller, '  ', n.caller.depth > 1));
      for (const child of n.children) body.push(callerLine(child, '    ', true));
    }
    if (d.endpoints_affected.length > 0) body.push(`  endpoints: ${d.endpoints_affected.join(', ')}`);
    if (d.crons_affected.length > 0) body.push(`  crons: ${d.crons_affected.join(', ')}`);
  }
  lines.push(wrapData('blast-radius', `pr:${slug}#${pr}`, body.join('\n')));
  const omitted = b.downstream.length - shown.length;
  if (omitted > 0) lines.push(`${omitted} more symbols omitted; open the PR in DevDigest.`);
  if (b.ref) lines.push(`Caller lines refer to indexed commit ${b.ref.slice(0, 12)}.`);
  return lines.join('\n');
}
