/* Pure domain helpers for the Blast radius card (no React). */
import type { BlastCallerHop, BlastDownstream, ChangedSymbol } from "@devdigest/shared";

/** Number of distinct changed symbols that have no downstream group. */
export function symbolsWithoutCallers(changed: ChangedSymbol[], downstream: BlastDownstream[]): number {
  const withCallers = new Set(downstream.map((d) => d.symbol));
  const names = new Set(changed.map((c) => c.name));
  let n = 0;
  for (const name of names) if (!withCallers.has(name)) n++;
  return n;
}

/** `file:line` label of a caller. */
export function callerLocation(file: string, line: number): string {
  return `${file}:${line}`;
}

/** True when the group hit the server's per-symbol caller cap. */
export function isCapped(group: { callers: BlastCallerHop[] }, max: number): boolean {
  return group.callers.length >= max;
}

/**
 * Direct callers in server order, each followed by the deeper callers that go through it
 * (`via === caller.name`; duplicate names attach to the first). Orphans come last.
 */
export function nestCallers(
  callers: BlastCallerHop[],
): { caller: BlastCallerHop; children: BlastCallerHop[] }[] {
  const roots = callers
    .filter((c) => c.depth === 1)
    .map((caller) => ({ caller, children: [] as BlastCallerHop[] }));
  const orphans: BlastCallerHop[] = [];
  for (const c of callers) {
    if (c.depth === 1) continue;
    const parent = roots.find((r) => r.caller.name === c.via);
    if (parent) parent.children.push(c);
    else orphans.push(c);
  }
  return [...roots, ...orphans.map((caller) => ({ caller, children: [] as BlastCallerHop[] }))];
}
