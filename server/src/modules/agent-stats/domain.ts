import type { AgentRunSummary, AgentStats, SeverityWeek, StatPoint } from '@devdigest/shared';
import {
  OTHER_CATEGORY,
  SEVERITY_WEEKS,
  TOP_CATEGORIES,
  TOP_SKILLS,
  WINDOW_DAYS,
} from './constants.js';

/**
 * Domain ring of the agent Stats tab: time windows, averages, rates, week
 * buckets and top-N lists over rows the repository already narrowed down.
 * Pure: data in, data out. All dates are UTC.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------- inputs

/** A run of the agent, as the averages need it. */
export interface RunRow {
  ranAt: Date;
  status: string | null;
  durationMs: number | null;
  costUsd: number | null;
}

/** Findings of one severity on one UTC day (YYYY-MM-DD). */
export interface SeverityDayCount {
  day: string;
  severity: string;
  count: number;
}

export interface CategoryCount {
  category: string;
  count: number;
}

/** A run whose trace lists the skills it used (post-M3 traces only). */
export interface TracedRun {
  ranAt: Date;
  skills: { id: string; name: string }[];
}

// ---------------------------------------------------------------- windows

/** YYYY-MM-DD of `d` in UTC. */
export function utcDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function utcMidnight(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export interface StatsWindow {
  /** UTC midnight of the first day of the window. */
  start: Date;
  /** Start of the previous window of the same length (for the cost delta). */
  previousStart: Date;
  /** The window's days, oldest first, today last. */
  days: string[];
}

/** The last `days` UTC days, today included. */
export function statsWindow(now: Date, days = WINDOW_DAYS): StatsWindow {
  const today = utcMidnight(now);
  const start = new Date(today.getTime() - (days - 1) * DAY_MS);
  return {
    start,
    previousStart: new Date(start.getTime() - days * DAY_MS),
    days: Array.from({ length: days }, (_, i) => utcDay(new Date(start.getTime() + i * DAY_MS))),
  };
}

/** Monday 00:00 UTC of the ISO week that contains `d`. */
export function isoWeekStart(d: Date): Date {
  const midnight = utcMidnight(d);
  const sinceMonday = (midnight.getUTCDay() + 6) % 7;
  return new Date(midnight.getTime() - sinceMonday * DAY_MS);
}

/** Starts (YYYY-MM-DD) of the last `n` ISO weeks, current week last. */
export function weekStarts(now: Date, n = SEVERITY_WEEKS): string[] {
  const current = isoWeekStart(now).getTime();
  return Array.from({ length: n }, (_, i) => utcDay(new Date(current - (n - 1 - i) * 7 * DAY_MS)));
}

// ---------------------------------------------------------------- aggregates

/** Runs per day over `days`, zero-filled. */
export function fillDays(days: string[], runs: Pick<RunRow, 'ranAt'>[]): StatPoint[] {
  const perDay = new Map<string, number>();
  for (const r of runs) {
    const day = utcDay(r.ranAt);
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  return days.map((label) => ({ label, value: perDay.get(label) ?? 0 }));
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** Averages count only finished (`done`) runs that recorded the value. */
export function averageOfDone(runs: RunRow[], pick: (r: RunRow) => number | null): number | null {
  const values: number[] = [];
  for (const r of runs) {
    if (r.status !== 'done') continue;
    const v = pick(r);
    if (v !== null && Number.isFinite(v)) values.push(v);
  }
  return average(values);
}

/** accepted / (accepted + dismissed); null when nothing is decided. */
export function acceptRate(accepted: number, dismissed: number): number | null {
  const decided = accepted + dismissed;
  return decided === 0 ? null : accepted / decided;
}

/** Current minus previous average; null when either is unknown. */
export function costDelta(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null) return null;
  return current - previous;
}

/** Severity counts per ISO week; days outside `weeks` and unknown severities are ignored. */
export function weekBuckets(weeks: string[], counts: SeverityDayCount[]): SeverityWeek[] {
  const buckets = new Map<string, SeverityWeek>(
    weeks.map((w) => [w, { week_start: w, critical: 0, warning: 0, suggestion: 0 }]),
  );
  for (const c of counts) {
    const week = buckets.get(utcDay(isoWeekStart(new Date(`${c.day}T00:00:00Z`))));
    if (!week) continue;
    const severity = c.severity.toUpperCase();
    if (severity === 'CRITICAL') week.critical += c.count;
    else if (severity === 'WARNING') week.warning += c.count;
    else if (severity === 'SUGGESTION') week.suggestion += c.count;
  }
  return weeks.map((w) => buckets.get(w)!);
}

/** The `n` largest categories by count (name ascending on ties), the rest summed as `other`. */
export function topCategories(counts: CategoryCount[], n = TOP_CATEGORIES): CategoryCount[] {
  const merged = new Map<string, number>();
  for (const c of counts) {
    const key = c.category.trim().toLowerCase() || OTHER_CATEGORY;
    merged.set(key, (merged.get(key) ?? 0) + c.count);
  }
  const named = [...merged.entries()]
    .filter(([category]) => category !== OTHER_CATEGORY)
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
  const top = named.slice(0, n);
  const rest = named.slice(n).reduce((sum, c) => sum + c.count, 0) + (merged.get(OTHER_CATEGORY) ?? 0);
  return rest > 0 ? [...top, { category: OTHER_CATEGORY, count: rest }] : top;
}

/**
 * For each skill, how many traced runs used it and the share of all traced
 * runs. Keyed by skill id; the name comes from the newest run (skills can be
 * renamed). Top `n` by runs, name ascending on ties.
 */
export function skillShares(traced: TracedRun[], n = TOP_SKILLS): AgentStats['skills'] {
  const bySkill = new Map<string, { name: string; nameAt: number; runs: number }>();
  for (const run of traced) {
    const seen = new Set<string>();
    for (const s of run.skills) {
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      const entry = bySkill.get(s.id);
      const at = run.ranAt.getTime();
      if (!entry) bySkill.set(s.id, { name: s.name, nameAt: at, runs: 1 });
      else {
        entry.runs++;
        if (at > entry.nameAt) Object.assign(entry, { name: s.name, nameAt: at });
      }
    }
  }
  const total = traced.length;
  const items = [...bySkill.entries()]
    .map(([skill_id, e]) => ({ skill_id, name: e.name, runs: e.runs, share: total === 0 ? 0 : e.runs / total }))
    .sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name))
    .slice(0, n);
  return { traced_runs: total, items };
}

// ---------------------------------------------------------------- payload

export interface StatsInput {
  agentId: string;
  now: Date;
  /** Runs since the previous window's start (covers both windows). */
  runs: RunRow[];
  outcomes: { accepted: number; dismissed: number };
  severityByDay: SeverityDayCount[];
  categories: CategoryCount[];
  traced: TracedRun[];
  recentRuns: AgentRunSummary[];
}

/** Assembles the Stats tab payload from the repository's rows. */
export function toStats(input: StatsInput): AgentStats {
  const window = statsWindow(input.now);
  const current = input.runs.filter((r) => r.ranAt >= window.start);
  const previous = input.runs.filter((r) => r.ranAt >= window.previousStart && r.ranAt < window.start);
  const avgCost = averageOfDone(current, (r) => r.costUsd);
  return {
    agent_id: input.agentId,
    window_days: window.days.length,
    runs_30d: current.length,
    runs_by_day: fillDays(window.days, current),
    avg_cost_usd: avgCost,
    avg_cost_delta_usd: costDelta(avgCost, averageOfDone(previous, (r) => r.costUsd)),
    avg_duration_ms: averageOfDone(current, (r) => r.durationMs),
    accepted: input.outcomes.accepted,
    dismissed: input.outcomes.dismissed,
    accept_rate: acceptRate(input.outcomes.accepted, input.outcomes.dismissed),
    severity_by_week: weekBuckets(weekStarts(input.now), input.severityByDay),
    findings_by_category: topCategories(input.categories),
    skills: skillShares(input.traced),
    recent_runs: input.recentRuns,
  };
}
