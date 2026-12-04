import type { AgentStats as Stats } from "@/lib/types";

export function AgentStats({ stats }: { stats: Stats }) {
  return (
    <dl>
      <dt>Runs</dt>
      <dd>{stats.runs}</dd>
      <dt>Avg duration</dt>
      <dd>{stats.avgDurationMs} ms</dd>
      <dt>Retried runs</dt>
      <dd>{stats.retriedRuns}</dd>
    </dl>
  );
}
