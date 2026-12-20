"use client";

import React from "react";

/**
 * Call `onTick` every `ms` while the browser tab is visible. A hidden tab stops
 * the timer (no automatic refresh); becoming visible again restarts it.
 */
export function useAutoRefresh(onTick: () => void, ms: number): void {
  const tick = React.useRef(onTick);
  React.useEffect(() => {
    tick.current = onTick;
  });

  React.useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const start = () => {
      stop();
      if (!document.hidden) timer = setInterval(() => tick.current(), ms);
    };
    const onVisibility = () => (document.hidden ? stop() : start());
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [ms]);
}
