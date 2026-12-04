"use client";

import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/hooks/keys";

/**
 * AD5.5: when the smart-diff revision doesn't match the PR head, refetch the
 * pull + smart-diff ONCE; if it still mismatches the caller falls back to
 * Original order with a notice.
 */
export function useRevisionRetry({
  prId,
  loaded,
  inSync,
  refetchSmartDiff,
}: {
  prId: string | null;
  loaded: boolean;
  inSync: boolean;
  refetchSmartDiff: () => unknown;
}) {
  const qc = useQueryClient();
  const retried = React.useRef(false);
  React.useEffect(() => {
    if (!loaded) return;
    if (inSync) {
      retried.current = false;
      return;
    }
    if (retried.current) return;
    retried.current = true;
    void qc.invalidateQueries({ queryKey: queryKeys.pull(prId) });
    void refetchSmartDiff();
  }, [loaded, inSync, prId, qc, refetchSmartDiff]);
}
