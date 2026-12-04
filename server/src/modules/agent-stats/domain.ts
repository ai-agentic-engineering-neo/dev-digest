import type { AgentStats, StatPoint } from '@devdigest/shared';

/**
 * Pure rules for the agent Stats tab: window math (UTC), zero-filling of the
 * per-day / per-week series, and rate / average null handling. No I/O; `now`
 * is always passed in.
 */

// ---- Read model loaded by the repository (see ports.ts AgentStatsStore) ----

/** Time bounds of one stats request (all UTC instants). */
export interface StatsRange {
  /** Current window `[from, to]`. */
  from: Date;
  to: Date;
  /** Previous window `[prevFrom, from)`. */
  prevFrom: Date;
  /** Lower bound of the per-day series (UTC midnight of its first day). */
  perDaySince: Date;
  /** Lower bound of the weekly series (UTC Monday of its first week). */
  weeklySince: Date;
}

export interface RunTotals {
  runs: number;
  runsPrev: number;
  /** Runs with a non-null cost_usd, and their sum (current / previous window). */
  costed: number;
  costSum: number;
  costedPrev: number;
  costSumPrev: number;
  avgDurationMs: number | null;
}

/** Findings in the window grouped by (severity, category). */
export interface FindingGroup {
  severity: string;
  category: string;
  total: number;
  accepted: number;
  dismissed: number;
}

export interface RecentRun {
  runId: string;
  ranAt: Date;
  repoId: string | null;
  prNumber: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  findings: number | null;
  source: 'local' | 'ci';
  status: string | null;
}

/** Read model the repository loads for one agent; the domain turns it into `AgentStats`. */
export interface AgentStatsRaw {
  runTotals: RunTotals;
  findingGroups: FindingGroup[];
  /** Last runs in the window, oldest→newest. */
  trend: { ranAt: Date; findings: number | null }[];
  /** Runs per UTC day (`YYYY-MM-DD`) since `perDaySince`; days without runs are absent. */
  runsPerDay: { day: string; count: number }[];
  /** Findings per (UTC Monday `YYYY-MM-DD`, severity) since `weeklySince`. */
  weeklySeverity: { weekStart: string; severity: string; count: number }[];
  /** Runs in the window that have a run_traces row. */
  tracedRuns: number;
  /** Per skill id: traced runs whose prompt included it; name = latest seen. */
  skills: { skillId: string; name: string; runs: number }[];
  /** Newest runs of the agent, not window-limited. */
  recentRuns: RecentRun[];
}

const DAY_MS = 86_400_000;
export const SEVERITIES = ['CRITICAL', 'WARNING', 'SUGGESTION'] as const;
export type StatsSeverity = (typeof SEVERITIES)[number];

/** Query windows for a stats request. `from..to` is current, `prevFrom..from` the previous one. */
export interface StatsWindow {
  days: number;
  to: Date;
  from: Date;
  prevFrom: Date;
  /** UTC midnight of the first `runs_per_day` label. */
  perDaySince: Date;
  /** UTC midnight of the first (oldest) weekly bucket's Monday. */
  weeklySince: Date;
  dayLabels: string[];
  weekLabels: string[];
}

/** `YYYY-MM-DD` of the UTC calendar day of `d`. */
export function utcDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function utcMidnight(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** `count` UTC day labels ending today (oldest→newest). */
export function dayLabels(now: Date, count: number): string[] {
  const today = utcMidnight(now).getTime();
  return Array.from({ length: count }, (_, i) => utcDay(new Date(today - (count - 1 - i) * DAY_MS)));
}

/** Monday (UTC) of the week containing `d`, at midnight. */
export function utcWeekStart(d: Date): Date {
  const midnight = utcMidnight(d);
  const sinceMonday = (midnight.getUTCDay() + 6) % 7; // Sun=0 → 6, Mon=1 → 0
  return new Date(midnight.getTime() - sinceMonday * DAY_MS);
}

/** `count` Monday labels ending with the current week (oldest→newest). */
export function weekLabels(now: Date, count: number): string[] {
  const current = utcWeekStart(now).getTime();
  return Array.from({ length: count }, (_, i) =>
    utcDay(new Date(current - (count - 1 - i) * 7 * DAY_MS)),
  );
}

export const WEEKLY_BUCKETS = 6;

export function statsWindow(now: Date, days: number): StatsWindow {
  const from = new Date(now.getTime() - days * DAY_MS);
  const days_ = dayLabels(now, days);
  const weeks = weekLabels(now, WEEKLY_BUCKETS);
  return {
    days,
    to: now,
    from,
    prevFrom: new Date(from.getTime() - days * DAY_MS),
    perDaySince: new Date(`${days_[0]}T00:00:00.000Z`),
    weeklySince: new Date(`${weeks[0]}T00:00:00.000Z`),
    dayLabels: days_,
    weekLabels: weeks,
  };
}

/** One point per label, value from `counts` or 0. */
export function zeroFill(labels: string[], counts: ReadonlyMap<string, number>): StatPoint[] {
  return labels.map((label) => ({ label, value: counts.get(label) ?? 0 }));
}

/** `part / whole`, or null when the denominator is 0. */
export function ratio(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null;
}

function isSeverity(s: string): s is StatsSeverity {
  return (SEVERITIES as readonly string[]).includes(s);
}

/** Assemble the contract from the raw aggregates the repository loaded. */
export function buildAgentStats(
  agent: { id: string; name: string },
  w: StatsWindow,
  raw: AgentStatsRaw,
): AgentStats {
  const bySeverity = { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 };
  const byCategory = new Map<string, number>();
  let findingsTotal = 0;
  let accepted = 0;
  let dismissed = 0;
  for (const g of raw.findingGroups) {
    findingsTotal += g.total;
    accepted += g.accepted;
    dismissed += g.dismissed;
    if (isSeverity(g.severity)) bySeverity[g.severity] += g.total;
    byCategory.set(g.category, (byCategory.get(g.category) ?? 0) + g.total);
  }

  const weekly = new Map(
    w.weekLabels.map((week_start) => [week_start, { week_start, CRITICAL: 0, WARNING: 0, SUGGESTION: 0 }]),
  );
  for (const row of raw.weeklySeverity) {
    const bucket = weekly.get(row.weekStart);
    if (bucket && isSeverity(row.severity)) bucket[row.severity] += row.count;
  }

  const { runs, runsPrev, costed, costSum, costedPrev, costSumPrev, avgDurationMs } = raw.runTotals;

  return {
    agent_id: agent.id,
    agent_name: agent.name,
    window_days: w.days,
    runs,
    runs_prev: runsPrev,
    findings_total: findingsTotal,
    accepted,
    dismissed,
    pending: findingsTotal - accepted - dismissed,
    accept_rate: ratio(accepted, accepted + dismissed),
    dismiss_rate: ratio(dismissed, accepted + dismissed),
    avg_findings_per_run: ratio(findingsTotal, runs),
    total_cost_usd: costed > 0 ? costSum : null,
    avg_cost_usd: ratio(costSum, costed),
    avg_cost_usd_prev: ratio(costSumPrev, costedPrev),
    avg_latency_ms: avgDurationMs,
    findings_by_severity: bySeverity,
    trend: raw.trend.map((r) => ({ label: r.ranAt.toISOString(), value: r.findings ?? 0 })),
    runs_per_day: zeroFill(w.dayLabels, new Map(raw.runsPerDay.map((r) => [r.day, r.count]))),
    skills_usage: raw.skills
      .map((s) => ({
        skill_id: s.skillId,
        name: s.name,
        runs: s.runs,
        share: ratio(s.runs, raw.tracedRuns) ?? 0,
      }))
      .sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name)),
    findings_by_severity_weekly: [...weekly.values()],
    findings_by_category: [...byCategory.entries()]
      .filter(([, count]) => count > 0)
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category)),
    recent_runs: raw.recentRuns.map((r) => ({
      run_id: r.runId,
      ran_at: r.ranAt.toISOString(),
      repo_id: r.repoId,
      pr_number: r.prNumber,
      tokens: r.tokensIn === null && r.tokensOut === null ? null : (r.tokensIn ?? 0) + (r.tokensOut ?? 0),
      cost_usd: r.costUsd,
      findings: r.findings,
      source: r.source,
      status: r.status,
    })),
  };
}
