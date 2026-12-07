/**
 * Delta between two labeled `eval:repeat --label X` series — the "before vs after a change"
 * view, each side backed by N runs. Diffs at three levels: per-test pass rate, per-practice
 * (the primary signal — which practice improved/regressed), and metrics.
 *
 *   pnpm eval:repeat skills/onion-architecture -n 5 --label baseline   # BEFORE the edit
 *   ...edit...
 *   pnpm eval:repeat skills/onion-architecture -n 5 --label candidate  # AFTER
 *   pnpm eval:delta baseline candidate
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { GREEN, RED, DIM, RESET } from "./ansi.js";
import { RESULTS_DIR } from "./artifacts/paths.js";
import type { NodeAggregate, Series, Stats } from "./records/stats.js";

interface RepeatFile {
  label: string;
  git_sha: string;
  dirty: boolean;
  times: number;
  tests: Record<string, NodeAggregate>;
}

function load(label: string): RepeatFile {
  const file = join(RESULTS_DIR, `repeat-${label}.json`);
  if (!existsSync(file)) {
    console.error(`No repeat run for '${label}'. Run: pnpm eval:repeat <pattern> -n <N> --label ${label}`);
    process.exit(1);
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

const rate = (s?: Series) => (s ? Math.round(s.rate * 100) : null);
const fmtRate = (p: number | null) => (p === null ? "  —" : `${p}`.padStart(3));

/** baseline → candidate with a colored delta; null side renders as `—`. */
function rateRow(indent: string, label: string, a?: Series, b?: Series): void {
  const pa = rate(a);
  const pb = rate(b);
  const d = pa !== null && pb !== null ? pb - pa : null;
  const col = d === null ? DIM : d > 0 ? GREEN : d < 0 ? RED : DIM;
  const dStr = d === null ? "n/a" : d > 0 ? `+${d}` : `${d}`;
  console.log(`${indent}${fmtRate(pa)}% -> ${fmtRate(pb)}%  ${col}Δ ${dStr.padStart(4)}${RESET}  ${label}`);
}

function metricRow(label: string, a: Stats, b: Stats): void {
  const d = b.mean - a.mean;
  const col = d === 0 ? DIM : d < 0 ? GREEN : RED; // fewer tokens/turns/ms is better
  const sign = d > 0 ? "+" : "";
  console.log(`      ${label}: ${a.mean.toFixed(0)} -> ${b.mean.toFixed(0)}  ${col}(${sign}${d.toFixed(0)})${RESET}`);
}

/** 3+ labels: one row per test and per practice, one pass-rate column per labeled series. */
function matrix(labels: string[]): void {
  const runs = labels.map(load);
  const cell = (s?: Series) => `${fmtRate(rate(s))}%`.padStart(Math.max(6, ...labels.map((l) => l.length)) + 2);
  const head = labels.map((l) => l.padStart(Math.max(6, ...labels.map((x) => x.length)) + 2)).join("");
  const nodeids = [...new Set(runs.flatMap((r) => Object.keys(r.tests)))].sort();
  for (const id of nodeids) {
    console.log(`\n${head}  ${DIM}(${runs.map((r) => `${r.times} runs`).join(" / ")})${RESET}`);
    console.log(`${runs.map((r) => cell(r.tests[id]?.pass)).join("")}  ${id.split(" > ").slice(-1)[0]}`);
    const practices = [...new Set(runs.flatMap((r) => Object.keys(r.tests[id]?.practices ?? {})))];
    for (const text of practices) {
      const t = text.length > 70 ? text.slice(0, 67) + "…" : text;
      console.log(`${runs.map((r) => cell(r.tests[id]?.practices[text])).join("")}    ${DIM}${t}${RESET}`);
    }
  }
}

function main(): void {
  const labels = process.argv.slice(2);
  if (labels.length > 2) return matrix(labels);
  const [labelA, labelB] = labels;
  if (!labelA || !labelB) {
    console.error("usage: pnpm eval:delta <baseline-label> <candidate-label> [more-labels…]   (3+ labels print a matrix)");
    process.exit(1);
  }
  const a = load(labelA);
  const b = load(labelB);
  console.log(`A = ${labelA}  sha ${a.git_sha}${a.dirty ? "-dirty" : ""}  (${a.times} runs)`);
  console.log(`B = ${labelB}  sha ${b.git_sha}${b.dirty ? "-dirty" : ""}  (${b.times} runs)`);

  const nodeids = [...new Set([...Object.keys(a.tests), ...Object.keys(b.tests)])].sort();
  for (const id of nodeids) {
    const ta = a.tests[id];
    const tb = b.tests[id];
    const shortId = id.split(" > ").slice(-1)[0];
    rateRow("\n  ", shortId, ta?.pass, tb?.pass);

    const practiceTexts = [...new Set([...Object.keys(ta?.practices ?? {}), ...Object.keys(tb?.practices ?? {})])];
    for (const text of practiceTexts) {
      const t = text.length > 70 ? text.slice(0, 67) + "…" : text;
      rateRow("      ", t, ta?.practices[text], tb?.practices[text]);
    }
    if (ta && tb) {
      metricRow("tok_out ", ta.metrics.outputTokens, tb.metrics.outputTokens);
      metricRow("turns   ", ta.metrics.numTurns, tb.metrics.numTurns);
      metricRow("duration", ta.metrics.durationMs, tb.metrics.durationMs);
    }
  }
}

main();
