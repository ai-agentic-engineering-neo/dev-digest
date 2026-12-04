import type { Run } from "@/lib/types";
import { MAX_RETRIES } from "./constants";
import { formatDuration, runStatusLabel } from "./helpers";

export function RunRow({ run }: { run: Run }) {
  return (
    <tr>
      <td>{run.id.slice(0, 7)}</td>
      <td>{runStatusLabel(run.status)}</td>
      <td>{formatDuration(run.durationMs)}</td>
      <td>{run.attempts}/{MAX_RETRIES}</td>
    </tr>
  );
}
