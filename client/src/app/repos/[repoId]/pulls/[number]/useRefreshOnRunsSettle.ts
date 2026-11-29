/* useRefreshOnRunsSettle — refresh the PR's runs and reviews once when the
   last active run settles, so the Files changed tab shows the new findings
   without a reload (RunStatus does the same, but only on the Agent runs tab). */
"use client";

import React from "react";

/** `running` = a run is active now; `refresh` is called on the running → idle edge. */
export function useRefreshOnRunsSettle(running: boolean, refresh: () => void) {
  const wasRunning = React.useRef(running);
  React.useEffect(() => {
    if (wasRunning.current && !running) refresh();
    wasRunning.current = running;
  }, [running, refresh]);
}
