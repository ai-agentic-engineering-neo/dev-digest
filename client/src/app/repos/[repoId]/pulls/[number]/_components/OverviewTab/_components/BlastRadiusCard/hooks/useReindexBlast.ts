"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { blastKeys } from "@/lib/hooks/blast";
import { useRepoIntelStatus, useResyncRepoIntel } from "@/lib/hooks/repo-intel";

/**
 * Re-index button logic: POST the resync, then watch the index state until `lastIndexedSha` or
 * `updatedAt` moves and read the blast radius again. The index status is terminal-only, so a
 * change of that stamp is the only completion signal.
 */
export function useReindexBlast(repoId: string, prId: string | null) {
  const qc = useQueryClient();
  const resync = useResyncRepoIntel(repoId);
  const [polling, setPolling] = useState(false);
  const status = useRepoIntelStatus(repoId, polling);
  // Stamp of the index when the resync started; null until a reading exists.
  const baseline = useRef<string | null>(null);
  const stamp = status.data ? `${status.data.lastIndexedSha}|${status.data.updatedAt}` : null;

  useEffect(() => {
    if (!polling || stamp === null) return;
    if (baseline.current === null) {
      baseline.current = stamp;
    } else if (stamp !== baseline.current) {
      setPolling(false);
      void qc.invalidateQueries({ queryKey: blastKeys.detail(prId) });
    }
  }, [polling, stamp, prId, qc]);

  const start = () => {
    baseline.current = stamp;
    setPolling(true);
    resync.mutate(undefined, { onError: () => setPolling(false) });
  };

  return { start, running: polling };
}
